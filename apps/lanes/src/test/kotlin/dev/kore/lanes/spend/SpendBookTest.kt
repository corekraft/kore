package dev.kore.lanes.spend

import dev.kore.lanes.requests.CreateRequestDraft
import dev.kore.lanes.requests.EmptyDigestHistory
import dev.kore.lanes.requests.InMemoryRequestStore
import dev.kore.lanes.requests.RequestBook
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class SpendBookTest {
    private val requestStore = InMemoryRequestStore()
    private val requestBook = RequestBook(requestStore, EmptyDigestHistory())
    private val store = InMemorySpendStore()
    private var clock: Instant = Instant.parse("2027-01-01T00:00:00Z")
    private val book = SpendBook(store, requestBook) { clock }

    @Test
    fun `records an entry with the time the service sets when it writes the row`() {
        val request = createRequest()

        val outcome = book.record(draft(request))

        assertThat(outcome.created).isTrue()
        assertThat(outcome.record).isEqualTo(
            SpendRecord(
                request = request,
                leaf = 11,
                kind = "sandbox",
                amountCents = 250L,
                currency = "USD",
                source = "sandbox run",
                entryId = "entry-1",
                at = clock,
            ),
        )
        assertThat(store.all()).containsExactly(outcome.record)
    }

    @Test
    fun `writes one row and returns the stored entry for the same entry id and the same body twice`() {
        val request = createRequest()
        val first = book.record(draft(request))
        clock = clock.plusSeconds(60)

        val repeat = book.record(draft(request))

        assertThat(repeat.created).isFalse()
        assertThat(repeat.record).isEqualTo(first.record)
        assertThat(store.all()).containsExactly(first.record)
    }

    @Test
    fun `refuses the same entry id with another amount with entry-conflict and writes no row`() {
        val request = createRequest()
        val first = book.record(draft(request, amountCents = 250L))

        val refusal = assertThrows<SpendRefused> { book.record(draft(request, amountCents = 300L)) }

        assertThat(refusal.error.code).isEqualTo("entry-conflict")
        assertThat(store.all()).containsExactly(first.record)
    }

    @Test
    fun `writes a new row for each call with no entry id and the same body`() {
        val request = createRequest()
        val first = book.record(draft(request, entryId = null))
        clock = clock.plusSeconds(60)
        val second = book.record(draft(request, entryId = null))

        assertThat(first.created).isTrue()
        assertThat(second.created).isTrue()
        assertThat(store.all()).containsExactly(first.record, second.record)
        assertThat(store.all().map { it.at }).containsExactly(
            Instant.parse("2027-01-01T00:00:00Z"),
            Instant.parse("2027-01-01T00:01:00Z"),
        )
    }

    @Test
    fun `refuses an unknown request with request-not-found and writes no row`() {
        createRequest()

        val refusal = assertThrows<SpendRefused> { book.record(draft("alpha-9")) }

        assertThat(refusal.error.code).isEqualTo("request-not-found")
        assertThat(refusal.error.message).contains("alpha-9")
        assertThat(store.all()).isEmpty()
    }

    private fun createRequest(product: String = "alpha"): String =
        requestBook.create(
            CreateRequestDraft("An idea", product, "https://example.test/$product/1"),
        ).request.key

    private fun draft(
        request: String,
        leaf: Int? = 11,
        kind: String = "sandbox",
        amountCents: Long = 250L,
        currency: String = "USD",
        source: String = "sandbox run",
        entryId: String? = "entry-1",
    ) = RecordSpendDraft(request, leaf, kind, amountCents, currency, source, entryId)
}
