package dev.kore.lanes.claims

import com.fasterxml.jackson.databind.ObjectMapper
import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

@RestController
class ClaimsController(
    private val store: ClaimStore,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    private val mapper = ObjectMapper()
    @PostMapping("/claims")
    fun makeClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String? = null,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        val (request, role) = try {
            parseRequest(body)
        } catch (refusal: ClaimRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        val key = idempotencyKey ?: return ResponseEntity.badRequest().body(missingIdempotencyKey())

        val isRepeat = store.byRequest(key) != null
        return when (val outcome = store.open(request.leaf, request.sandbox, role, key)) {
            is ClaimOutcome.Done -> {
                val statusCode = if (isRepeat) HttpStatus.OK else HttpStatus.CREATED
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
        return try {
            val request = mapper.readValue(body, MakeClaimRequest::class.java)
            when {
                request.leaf < 1 -> throw ClaimRequestRefused(badRequestBody("Leaf must be at least 1"))
                request.sandbox.isBlank() -> throw ClaimRequestRefused(badRequestBody("Sandbox is blank"))
                request.role.isBlank() -> throw ClaimRequestRefused(badRequestBody("Role is blank"))
                else -> {
                    try {
                        val role = Role.entries.single { it.wire == request.role }
                        request to role
                    } catch (_: NoSuchElementException) {
                        throw ClaimRequestRefused(badRequestBody("Role ${request.role} is unknown"))
                    }
                }
            }
        } catch (e: ClaimRequestRefused) {
            throw e
        } catch (e: Exception) {
            throw ClaimRequestRefused(badRequestBody("Body is not valid JSON"))
        }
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

    private fun leafAlreadyClaimed() = ErrorBody(
        code = "leaf-already-claimed",
        message = "Another claim holds this leaf",
        next = "Pick another leaf, or wait until the claim ends.",
    )

    private class ClaimRequestRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val FLAG = "lanes-claims"
        const val MAKE_CLAIM_SCOPE = "make-claim"
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
    }
}
