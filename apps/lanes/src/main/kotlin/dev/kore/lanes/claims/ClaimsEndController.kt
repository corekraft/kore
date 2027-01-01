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
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

@RestController
class ClaimsEndController(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    private val mapper = JsonMapper.builder().build()

    @PostMapping("/claims/{key}/end")
    fun endClaim(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
        @PathVariable key: String,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()

        val store = storeProvider.getIfUnique() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(noDurableStore())

        val verdict = gate.check(authorization, WRITE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)

        val reason = try {
            parseEndReason(body)
        } catch (refusal: EndRequestRefused) {
            return ResponseEntity.badRequest().body(refusal.error)
        }

        return when (val outcome = store.end(key, reason)) {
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

    private fun parseEndReason(body: String?): EndReason {
        if (body == null) throw EndRequestRefused(badRequestBody("Body is missing"))
        val node = try {
            mapper.readTree(body)
        } catch (_: JacksonException) {
            throw EndRequestRefused(badRequestBody("Body is not valid JSON"))
        }
        if (!node.isObject) throw EndRequestRefused(badRequestBody("Body is not a JSON object"))

        val reasonNode = node.get("reason")
        if (reasonNode == null || !reasonNode.isString) {
            throw EndRequestRefused(badRequestBody("Reason must be merged or sandbox-gone"))
        }
        return when (reasonNode.asString()) {
            EndReason.MERGED.wire -> EndReason.MERGED
            EndReason.SANDBOX_GONE.wire -> EndReason.SANDBOX_GONE
            else -> throw EndRequestRefused(badRequestBody("Reason must be merged or sandbox-gone"))
        }
    }

    private fun badRequestBody(message: String) = ErrorBody(
        code = "bad-request",
        message = message,
        next = "Send a JSON body with reason set to merged or sandbox-gone.",
    )

    private fun claimNotFound() = ErrorBody(
        code = "claim-not-found",
        message = "No claim has this key",
        next = "Check the claim key with GET /claims/{key} and send the end call again.",
    )

    private fun claimAlreadyEnded() = ErrorBody(
        code = "claim-already-ended",
        message = "This claim already ended",
        next = "Read the claim with GET /claims/{key} to see its endReason. Do not end it again.",
    )

    private fun noDurableStore() = ErrorBody(
        code = "no-durable-store",
        message = "This Lanes install has no claim database",
        next = "The database is not configured. The lead of Lanes configures the database. A retry does not help.",
    )

    private class EndRequestRefused(val error: ErrorBody) : Exception(error.message)

    companion object {
        const val FLAG = "lanes-claims"
        const val WRITE_SCOPE = "write-request-state"
    }
}
