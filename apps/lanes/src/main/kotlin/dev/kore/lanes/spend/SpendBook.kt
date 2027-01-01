package dev.kore.lanes.spend

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.requests.RequestBook
import java.time.Instant

data class RecordSpendOutcome(val record: SpendRecord, val created: Boolean)

class SpendBook(
    private val store: SpendStore,
    private val requests: RequestBook,
    private val now: () -> Instant = { Instant.now() },
) {
    @Synchronized
    fun record(draft: RecordSpendDraft): RecordSpendOutcome {
        if (requests.read(draft.request) == null) {
            throw SpendRefused(
                ErrorBody(
                    code = "request-not-found",
                    message = "No request has the key `${draft.request}`.",
                    next = "Send GET /requests to list the requests that exist, then send the spend with one of their keys.",
                ),
            )
        }
        val entryId = draft.entryId
        if (entryId != null) {
            val existing = store.all().firstOrNull { it.entryId == entryId }
            if (existing != null) {
                if (existing.hasSameBody(draft)) return RecordSpendOutcome(existing, created = false)
                throw SpendRefused(
                    ErrorBody(
                        code = "entry-conflict",
                        message = "An entry with this entryId already holds another body. Lanes keeps the first entry and writes no row.",
                        next = "Send the same body again with this entryId, or send the new entry with a new entryId.",
                    ),
                )
            }
        }
        val record =
            SpendRecord(
                request = draft.request,
                leaf = draft.leaf,
                kind = draft.kind,
                amountCents = draft.amountCents,
                currency = draft.currency,
                source = draft.source,
                entryId = entryId,
                at = now(),
            )
        store.append(record)
        return RecordSpendOutcome(record, created = true)
    }
}

private fun SpendRecord.hasSameBody(draft: RecordSpendDraft): Boolean =
    request == draft.request &&
        leaf == draft.leaf &&
        kind == draft.kind &&
        amountCents == draft.amountCents &&
        currency == draft.currency &&
        source == draft.source
