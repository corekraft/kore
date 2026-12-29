package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.eligibility
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class LeafNotEligibleBody(
    val code: String,
    val message: String,
    val next: String,
    val reason: String,
)

@RestController
class ClaimsController(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val port: GitHubPort,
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

        val stored = store.byRequest(key)
        if (stored != null) {
            if (stored.leaf == request.leaf && stored.sandbox == request.sandbox && stored.role == role) {
                return ResponseEntity.ok(stored)
            }
            return ResponseEntity.status(HttpStatus.CONFLICT).body(requestIdReused())
        }
        val open =
            store.list(ClaimFilter(open = true, leaf = request.leaf))
                .firstOrNull { it.sandbox == request.sandbox && it.role == role }
        if (open != null) return ResponseEntity.ok(open)

        when (val result = eligibility(request.leaf, port)) {
            is GitHubResult.Done -> {
                val reason = result.value
                if (reason != "eligible") {
                    return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                        .body(leafNotEligible(request.leaf, reason))
                }
            }
            is GitHubResult.Refused ->
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(githubRefusalBody(result))
        }

        return answerOf(openClaim(store, request.leaf, request.sandbox, role, key))
    }

    @PostMapping("/claims/{key}/give-back")
    fun giveBackClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.check(authorization, MAKE_CLAIM_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        try {
            parseGiveBackRequest(body)
        } catch (refusal: GiveBackRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        return when (val outcome = store.end(key, EndReason.GIVEN_BACK)) {
            is ClaimOutcome.Done -> ResponseEntity.ok(outcome.claim)
            is ClaimOutcome.Refused -> when (outcome.refusal) {
                ClaimRefusal.CLAIM_NOT_FOUND -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(claimNotFound())
                ClaimRefusal.CLAIM_ALREADY_ENDED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(claimAlreadyEnded())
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

    private fun leafNotEligible(leaf: Int, reason: String) = LeafNotEligibleBody(
        code = "leaf-not-eligible",
        message = "Leaf $leaf is not eligible because of `$reason`.",
        next = nextStepForEligibility(reason),
        reason = reason,
    )

    private fun nextStepForEligibility(reason: String): String =
        when (reason) {
            "issue-closed" -> "Pick an open leaf."
            "has-sub-issues" -> "Claim one of its sub-issues."
            "has-open-blocker" -> "Wait until the blocker closes."
            "not-ready-for-agent" -> "Wait until ticket review passes."
            "pull-request-open" -> "Wait until the pull request closes or merges."
            else -> "Pick an eligible leaf."
        }

    private fun noDurableStore() = ErrorBody(
        code = "no-durable-store",
        message = "This Lanes install has no claim database",
        next = "The database is not configured. The lead of Lanes configures the database. A retry does not help.",
    )

    private fun claimNotFound() = ErrorBody(
        code = "claim-not-found",
        message = "No claim has this key",
        next = "Check the claim key and try again.",
    )

    private fun claimAlreadyEnded() = ErrorBody(
        code = "claim-already-ended",
        message = "This claim already ended",
        next = "There is nothing to give back. Do not send this call again.",
    )

    private fun parseGiveBackRequest(body: String?): String {
        if (body == null) throw GiveBackRequestRefused(badGiveBackBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (e: JacksonException) {
            throw GiveBackRequestRefused(badGiveBackBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw GiveBackRequestRefused(badGiveBackBody("Body is not a JSON object"))

        val reasonNode = node.get("reason")
        if (reasonNode == null || !reasonNode.isString) {
            throw GiveBackRequestRefused(badGiveBackBody("Reason must be a string"))
        }
        val reason = reasonNode.asString()

        if (reason.isBlank() || reason.length > 200) {
            throw GiveBackRequestRefused(badGiveBackBody("Reason must be 1 to 200 characters"))
        }

        val refusalCode = refusal(reason)
        if (refusalCode != null) {
            throw GiveBackRequestRefused(redactionRefusal())
        }

        return reason
    }

    private fun badGiveBackBody(message: String) = ErrorBody(
        code = "bad-request",
        message = message,
        next = "Send a JSON body with reason (string, 1 to 200 characters).",
    )

    private fun redactionRefusal() = ErrorBody(
        code = "bad-request",
        message = "Reason contains a token-like text or private path",
        next = "Remove each token-like text, such as a hash of 32 or more hex characters, and each private path (/home/, /Users/, ~/) from the reason. Then send it again.",
    )

    private class ClaimRequestRefused(val error: ErrorBody) : Exception(error.message)

    private class GiveBackRequestRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val FLAG = "lanes-claims"
        const val MAKE_CLAIM_SCOPE = "make-claim"
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
    }
}
