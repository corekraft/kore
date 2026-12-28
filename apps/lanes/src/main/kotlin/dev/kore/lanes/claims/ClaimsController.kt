package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

@RestController
class ClaimsController(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    private val mapper = JsonMapper.builder().build()
    @PostMapping("/claims")
    fun makeClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String? = null,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        val (request, role) = try {
            parseRequest(body)
        } catch (refusal: ClaimRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        val key = idempotencyKey ?: return ResponseEntity.badRequest().body(missingIdempotencyKey())
        if (key.isBlank() || key.length > 64) {
            return ResponseEntity.badRequest().body(invalidIdempotencyKey())
        }

        val existingClaimForKey = store.byRequest(key)
        if (existingClaimForKey != null && (existingClaimForKey.leaf != request.leaf || existingClaimForKey.sandbox != request.sandbox || existingClaimForKey.role != role)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }

        val existingClaimForLeafSandbox = store.list(ClaimFilter(open = true, leaf = request.leaf))
            .firstOrNull { it.sandbox == request.sandbox && it.role == role }

        return when (val outcome = store.open(request.leaf, request.sandbox, role, key)) {
            is ClaimOutcome.Done -> {
                val statusCode = if (existingClaimForKey != null || existingClaimForLeafSandbox != null) HttpStatus.OK else HttpStatus.CREATED
                ResponseEntity.status(statusCode).body(outcome.claim)
            }
            is ClaimOutcome.Refused -> when (outcome.refusal) {
                ClaimRefusal.LEAF_ALREADY_CLAIMED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(leafAlreadyClaimed())
                else -> ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build<Any>()
            }
        }
    }

    private fun parseRequest(body: String?): Pair<MakeClaimRequest, Role> {
        if (body == null) throw ClaimRequestRefused(badRequestBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (e: JacksonException) {
            throw ClaimRequestRefused(badRequestBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw ClaimRequestRefused(badRequestBody("Body is not a JSON object"))

        val leafNode = node.get("leaf")
        if (leafNode == null || !leafNode.isIntegralNumber || !leafNode.canConvertToInt() || leafNode.asInt() < 1) {
            throw ClaimRequestRefused(badRequestBody("Leaf must be an integer at least 1"))
        }
        val leaf = leafNode.asInt()

        val sandboxNode = node.get("sandbox")
        if (sandboxNode == null || !sandboxNode.isString || sandboxNode.asString().isBlank()) {
            throw ClaimRequestRefused(badRequestBody("Sandbox must be a non-empty string"))
        }
        val sandbox = sandboxNode.asString()

        val roleNode = node.get("role")
        if (roleNode == null || !roleNode.isString || roleNode.asString().isBlank()) {
            throw ClaimRequestRefused(badRequestBody("Role must be a non-empty string"))
        }
        val roleString = roleNode.asString()

        val role = try {
            Role.entries.single { it.wire == roleString }
        } catch (_: NoSuchElementException) {
            throw ClaimRequestRefused(badRequestBody("Role $roleString is unknown"))
        }

        return MakeClaimRequest(leaf, sandbox, roleString) to role
    }

    private fun badRequestBody(reason: String) = ErrorBody(
        code = "bad-request",
        message = reason,
        next = "Send a JSON body with leaf (integer >= 1), sandbox (non-empty string) and role (worker, envoy or lane-lead).",
    )

    private fun missingIdempotencyKey() = ErrorBody(
        code = "bad-request",
        message = "Idempotency-Key header is missing",
        next = "Send the Idempotency-Key header with a unique value for each new claim.",
    )

    private fun invalidIdempotencyKey() = ErrorBody(
        code = "bad-request",
        message = "Idempotency-Key is blank or longer than 64 characters",
        next = "Send a non-empty Idempotency-Key with at most 64 characters.",
    )

    private fun requestIdReused() = ErrorBody(
        code = "request-id-reused",
        message = "This Idempotency-Key already opened a different claim",
        next = "Send a new Idempotency-Key for a different leaf, sandbox, or role.",
    )

    private fun leafAlreadyClaimed() = ErrorBody(
        code = "leaf-already-claimed",
        message = "Another claim holds this leaf",
        next = "Pick another leaf, or wait until the claim ends.",
    )

    private fun noDurableStore() = ErrorBody(
        code = "no-durable-store",
        message = "This Lanes install has no claim database",
        next = "The database is not configured. The lead of Lanes configures the database. A retry does not help.",
    )

    private class ClaimRequestRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val FLAG = "lanes-claims"
        const val MAKE_CLAIM_SCOPE = "make-claim"
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
    }
}
