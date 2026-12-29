package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity

sealed interface ClaimOpening {
    data class Opened(val status: HttpStatus, val claim: Claim) : ClaimOpening

    data class Refused(val status: HttpStatus, val error: ErrorBody?) : ClaimOpening
}

fun openClaim(
    store: ClaimStore,
    leaf: Int,
    sandbox: String,
    role: Role,
    requestId: String,
    holder: String,
    product: String? = null,
): ClaimOpening {
    val existingClaimForKey = store.byRequest(requestId)
    if (existingClaimForKey != null &&
        (existingClaimForKey.leaf != leaf ||
            existingClaimForKey.sandbox != sandbox ||
            existingClaimForKey.role != role ||
            existingClaimForKey.holder != holder)
    ) {
        return ClaimOpening.Refused(HttpStatus.CONFLICT, requestIdReused())
    }

    val existingClaimForLeafSandbox = store.list(ClaimFilter(open = true, leaf = leaf))
        .firstOrNull { it.sandbox == sandbox && it.role == role && it.holder == holder }

    return when (val outcome = store.open(leaf, sandbox, role, requestId, holder, product)) {
        is ClaimOutcome.Done -> {
            val statusCode =
                if (existingClaimForKey != null || existingClaimForLeafSandbox != null) HttpStatus.OK else HttpStatus.CREATED
            ClaimOpening.Opened(statusCode, outcome.claim)
        }
        is ClaimOutcome.Refused -> when (outcome.refusal) {
            ClaimRefusal.LEAF_ALREADY_CLAIMED ->
                ClaimOpening.Refused(HttpStatus.CONFLICT, leafAlreadyClaimed())
            else -> ClaimOpening.Refused(HttpStatus.INTERNAL_SERVER_ERROR, null)
        }
    }
}

fun answerOf(opening: ClaimOpening): ResponseEntity<*> =
    when (opening) {
        is ClaimOpening.Opened -> ResponseEntity.status(opening.status).body(opening.claim)
        is ClaimOpening.Refused ->
            opening.error?.let { ResponseEntity.status(opening.status).body(it) }
                ?: ResponseEntity.status(opening.status).build<Any>()
    }

fun requestIdReused() = ErrorBody(
    code = "request-id-reused",
    message = "This Idempotency-Key already opened a different claim",
    next = "Send a new Idempotency-Key for a different leaf, sandbox, or role.",
)

fun leafAlreadyClaimed() = ErrorBody(
    code = "leaf-already-claimed",
    message = "Another claim holds this leaf",
    next = "Pick another leaf, or wait until the claim ends.",
)
