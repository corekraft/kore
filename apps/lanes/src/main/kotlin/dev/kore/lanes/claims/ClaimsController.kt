package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class ClaimAnswer(
    val key: String,
    val leaf: Int,
    val sandbox: String,
    val role: String,
    val startedAt: String,
    val endedAt: String?,
    val endReason: String?,
)

fun claimAnswerOf(claim: Claim): ClaimAnswer =
    ClaimAnswer(
        key = claim.key,
        leaf = claim.leaf,
        sandbox = claim.sandbox,
        role = claim.role.wire,
        startedAt = claim.startedAt.toString(),
        endedAt = claim.endedAt?.toString(),
        endReason = claim.endReason?.wire,
    )

@RestController
@ConditionalOnProperty("lanes.database.url")
class ClaimsController(private val store: ClaimStore, private val gate: BearerGate, private val flags: FlagSource) {
    @PostMapping("/claims")
    fun make(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, MAKE_SCOPE)
        if (verdict is GateVerdict.Refused) return refused(verdict.status, verdict.error)
        if (idempotencyKey.isNullOrBlank() || idempotencyKey.length > MAX_REQUEST_ID_LENGTH) {
            return refused(HttpStatus.BAD_REQUEST, keyError())
        }
        val request = try {
            parseMakeClaimRequest(body)
        } catch (refusal: ClaimRequestRefused) {
            return refused(HttpStatus.BAD_REQUEST, refusal.error)
        }
        return try {
            when (val outcome = store.open(request.leaf, request.sandbox, request.role, idempotencyKey)) {
                is ClaimOutcome.Done ->
                    ResponseEntity.status(if (outcome.created) HttpStatus.CREATED else HttpStatus.OK).body(claimAnswerOf(outcome.claim))
                is ClaimOutcome.Refused -> when (outcome.refusal) {
                    ClaimRefusal.LEAF_ALREADY_CLAIMED -> refused(HttpStatus.CONFLICT, leafClaimedError(request.leaf))
                    else -> error("An open never refuses with ${outcome.refusal.code}. Check the claim store.")
                }
            }
        } catch (refusal: IllegalArgumentException) {
            refused(
                HttpStatus.BAD_REQUEST,
                ErrorBody(
                    code = "bad-request",
                    message = refusal.message.orEmpty(),
                    next = "Send a new Idempotency-Key for a new request. To repeat a request, send its key with the leaf, sandbox and role of its first call.",
                ),
            )
        }
    }

    private fun keyError(): ErrorBody =
        ErrorBody(
            code = "bad-request",
            message = "The header Idempotency-Key is missing, blank, or longer than $MAX_REQUEST_ID_LENGTH characters.",
            next = "Send the header Idempotency-Key with a new UUID for each new request, and the same value on each retry of that request.",
        )

    private fun refused(status: HttpStatus, error: ErrorBody): ResponseEntity<ErrorBody> =
        ResponseEntity.status(status).body(error)

    private companion object {
        const val FLAG = "lanes-claims"
        const val MAKE_SCOPE = "make-claim"
    }
}
