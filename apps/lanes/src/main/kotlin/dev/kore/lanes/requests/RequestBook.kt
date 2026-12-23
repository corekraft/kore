package dev.kore.lanes.requests

import dev.kore.lanes.api.ErrorBody

data class CreateOutcome(val request: Request, val created: Boolean)

class RequestRefused(val error: ErrorBody) : RuntimeException(error.message)

class RequestBook(private val store: RequestStore, private val history: DigestHistory) {
    @Synchronized
    fun create(draft: CreateRequestDraft): CreateOutcome {
        store.all().firstOrNull { it.sourceLink == draft.sourceLink }?.let { return CreateOutcome(it, created = false) }
        val key = "${draft.product}-${nextNumber(draft.product)}"
        if (key.length > MAX_KEY_LENGTH) {
            throw RequestRefused(
                ErrorBody(
                    code = "bad-request",
                    message = "The key `$key` of product `${draft.product}` has ${key.length} characters, and a key holds at most $MAX_KEY_LENGTH. Lanes never cuts a key.",
                    next = "Send the request again with a shorter product slug, so that the key holds at most $MAX_KEY_LENGTH characters.",
                ),
            )
        }
        val request = Request(key, draft.title, draft.product, draft.sourceLink, state = "received")
        store.append(request)
        return CreateOutcome(request, created = true)
    }

    fun read(key: String): Request? = store.all().firstOrNull { it.key == key }

    fun list(product: String?, state: String?): List<Request> =
        store.all().filter { (product == null || it.product == product) && (state == null || it.state == state) }

    private fun nextNumber(product: String): Long {
        val numbers = (store.all().map { it.key } + history.keys()).mapNotNull { numberOf(it, product) }
        return (numbers.maxOrNull() ?: 0L) + 1
    }

    private fun numberOf(key: String, product: String): Long? =
        if (key.substringBeforeLast('-') == product) key.substringAfterLast('-').toLongOrNull() else null

    companion object {
        const val MAX_KEY_LENGTH = 32
    }
}
