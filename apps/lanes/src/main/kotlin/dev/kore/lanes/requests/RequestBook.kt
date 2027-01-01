package dev.kore.lanes.requests

import dev.kore.lanes.api.ErrorBody

data class CreateOutcome(val request: Request, val created: Boolean)

class RequestRefused(val error: ErrorBody) : RuntimeException(error.message)

class StateMoveInvalid(val error: ErrorBody) : RuntimeException(error.message)

fun isSteered(request: Request): Boolean = false

class RequestBook(private val store: RequestStore, private val history: DigestHistory) {
    @Synchronized
    fun create(draft: CreateRequestDraft): CreateOutcome {
        store.all().lastOrNull { it.sourceLink == draft.sourceLink }?.let { return CreateOutcome(it, created = false) }
        val key = "${draft.product}-${nextNumber(draft.product)}"
        if (key.length > MAX_KEY_LENGTH) {
            throw RequestRefused(
                ErrorBody(
                    code = "bad-request",
                    message = "The key of this product has ${key.length} characters, and a key holds at most $MAX_KEY_LENGTH. Lanes never cuts a key.",
                    next = "Send the request again with a shorter product slug, so that the key holds at most $MAX_KEY_LENGTH characters.",
                ),
            )
        }
        val request = Request(key, draft.title, draft.product, draft.sourceLink, state = "received")
        store.append(request)
        return CreateOutcome(request, created = true)
    }

    @Synchronized
    fun moveToGrilling(key: String): Request? {
        val request = read(key) ?: return null
        if (request.state == "grilling") return request
        if (request.state != "received") {
            throw stateMoveInvalid(
                request,
                "grilling",
                "Only a request in the state `received` can move to `grilling`.",
            )
        }
        return append(request.copy(state = "grilling"))
    }

    @Synchronized
    fun moveToSpecced(key: String, briefLink: String, specIssue: Int): Request? {
        val request = read(key) ?: return null
        if (request.state == "specced") {
            if (request.briefLink == briefLink && request.specIssue == specIssue) return request
            if (isSteered(request)) {
                return append(request.copy(state = "specced", briefLink = briefLink, specIssue = specIssue))
            }
            throw stateMoveInvalid(
                request,
                "specced",
                "The request already holds brief `${request.briefLink}` and spec issue ${request.specIssue}, and a request holds one brief and one spec issue.",
            )
        }
        if (request.state != "grilling") {
            throw stateMoveInvalid(
                request,
                "specced",
                "Only a request in the state `grilling` can move to `specced`.",
            )
        }
        return append(request.copy(state = "specced", briefLink = briefLink, specIssue = specIssue))
    }

    @Synchronized
    fun close(key: String, reason: String, note: String? = null): Request? {
        val request = read(key) ?: return null
        if (reason !in END_REASONS) {
            throw RequestRefused(
                ErrorBody(
                    code = "bad-request",
                    message = "The reason is not an end reason. The end reasons are ${END_REASONS.joinToString()}.",
                    next = "Send the request again with one of ${END_REASONS.joinToString()} as the reason.",
                ),
            )
        }
        if (request.state == "closed") {
            if (request.endReason == reason && request.note == note) return request
            throw stateMoveInvalid(
                request,
                "close",
                "A closed request keeps its end reason `${request.endReason}` and its note. Send the same reason and the same note as the closing call.",
                "Send GET /requests/${request.key} to read the end reason and the note of the closed request, then repeat that reason and that note or send no close call.",
            )
        }
        if (request.state !in CLOSE_STATES) {
            throw stateMoveInvalid(
                request,
                "close",
                "Only a request in one of the states ${CLOSE_STATES.joinToString()} can close.",
            )
        }
        return append(request.copy(state = "closed", endReason = reason, note = note))
    }

    fun read(key: String): Request? = store.all().lastOrNull { it.key == key }

    fun list(product: String?, state: String?): List<Request> =
        store.all().associateBy { it.key }.values
            .filter { (product == null || it.product == product) && (state == null || it.state == state) }

    private fun append(request: Request): Request {
        store.append(request)
        return request
    }

    private fun stateMoveInvalid(
        request: Request,
        move: String,
        rule: String,
        next: String = "Send GET /requests/${request.key} to read the state of the request, then send a move that the state allows.",
    ): Nothing =
        throw StateMoveInvalid(
            ErrorBody(
                code = "state-move-invalid",
                message = "A request in the state `${request.state}` cannot move to `$move`. $rule",
                next = next,
            ),
        )

    private fun nextNumber(product: String): Long {
        val numbers = (store.all().map { it.key } + history.keys()).mapNotNull { numberOf(it, product) }
        return (numbers.maxOrNull() ?: 0L) + 1
    }

    private fun numberOf(key: String, product: String): Long? =
        if (key.substringBeforeLast('-') == product) key.substringAfterLast('-').toLongOrNull() else null

    companion object {
        const val MAX_KEY_LENGTH = 32
        val CLOSE_STATES = listOf("received", "grilling", "specced", "delivering")
    }
}
