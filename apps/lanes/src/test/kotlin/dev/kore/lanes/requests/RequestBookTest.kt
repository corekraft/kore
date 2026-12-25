package dev.kore.lanes.requests

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RequestBookTest {
    private val store = InMemoryRequestStore()
    private val history = FakeDigestHistory()
    private val book = RequestBook(store, history)

    @Test
    fun `creates the first request of a product as product-1 in the state received`() {
        val outcome = book.create(draft("alpha", "https://example.test/alpha/1"))

        assertThat(outcome.created).isTrue()
        assertThat(outcome.request.key).isEqualTo("alpha-1")
        assertThat(outcome.request.state).isEqualTo("received")
    }

    @Test
    fun `numbers each product on its own counter`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))

        assertThat(book.create(draft("alpha", "https://example.test/alpha/2")).request.key).isEqualTo("alpha-2")
        assertThat(book.create(draft("beta", "https://example.test/beta/1")).request.key).isEqualTo("beta-1")
    }

    @Test
    fun `returns the same request and writes no row for a repeat with the same source link`() {
        val first = book.create(draft("alpha", "https://example.test/alpha/1")).request

        val repeat = book.create(draft("alpha", "https://example.test/alpha/1", title = "Another title"))

        assertThat(repeat.created).isFalse()
        assertThat(repeat.request).isEqualTo(first)
        assertThat(store.all()).hasSize(1)
    }

    @Test
    fun `starts a counter above the highest key that the digest history shows, after a restore`() {
        history.show("alpha-4", "alpha-9", "beta-20")

        assertThat(book.create(draft("alpha", "https://example.test/alpha/1")).request.key).isEqualTo("alpha-10")
    }

    @Test
    fun `accepts a key of 32 characters, and refuses one of 33 with a clear error and no row`() {
        assertThat(book.create(draft("a".repeat(30), "https://example.test/long/1")).request.key).hasSize(32)

        val refusal = assertThrows<RequestRefused> { book.create(draft("a".repeat(31), "https://example.test/long/2")) }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("33 characters", "at most 32")
        assertThat(store.all()).hasSize(1)
    }

    @Test
    fun `refuses a key that is too long without echoing the product that was sent`() {
        val product = "0123456789abcdef".repeat(2)

        val refusal = assertThrows<RequestRefused> { book.create(draft(product, "https://example.test/hex/1")) }

        assertThat(refusal.error.message).doesNotContain(product)
        assertThat(refusal.error.message).contains("at most 32")
    }

    @Test
    fun `reads a request by its key, and lists the requests of one product`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.create(draft("beta", "https://example.test/beta/1"))

        assertThat(book.read("alpha-1")?.product).isEqualTo("alpha")
        assertThat(book.read("alpha-2")).isNull()
        assertThat(book.list("alpha", null).map { it.key }).containsExactly("alpha-1")
        assertThat(book.list(null, "closed")).isEmpty()
    }

    private fun draft(product: String, sourceLink: String, title: String = "An idea") =
        CreateRequestDraft(title = title, product = product, sourceLink = sourceLink)

    private class FakeDigestHistory : DigestHistory {
        private val shown = mutableListOf<String>()

        fun show(vararg keys: String) {
            shown += keys
        }

        override fun keys(): List<String> = shown.toList()
    }
}
