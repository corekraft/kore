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

    @Test
    fun `moves a received request to grilling and keeps the earlier row`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))

        val moved = book.moveToGrilling("alpha-1")

        assertThat(moved?.state).isEqualTo("grilling")
        assertThat(book.read("alpha-1")?.state).isEqualTo("grilling")
        assertThat(store.all().map { it.state }).containsExactly("received", "grilling")
    }

    @Test
    fun `returns the request and writes no row for grilling from grilling`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        val first = book.moveToGrilling("alpha-1")

        val repeat = book.moveToGrilling("alpha-1")

        assertThat(repeat).isEqualTo(first)
        assertThat(store.all()).hasSize(2)
    }

    @Test
    fun `refuses specced from received with state-move-invalid and writes no row`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))

        val refusal = assertThrows<StateMoveInvalid> {
            book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)
        }

        assertThat(refusal.error.code).isEqualTo("state-move-invalid")
        assertThat(store.all().map { it.state }).containsExactly("received")
    }

    @Test
    fun `moves a grilling request to specced with its brief link and spec issue`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.moveToGrilling("alpha-1")

        val moved = book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)

        assertThat(moved?.state).isEqualTo("specced")
        assertThat(moved?.briefLink).isEqualTo("https://example.test/brief/1")
        assertThat(moved?.specIssue).isEqualTo(11)
        assertThat(store.all().map { it.state }).containsExactly("received", "grilling", "specced")
    }

    @Test
    fun `returns the same request and writes no row for a repeat specced call with the same values`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.moveToGrilling("alpha-1")
        val first = book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)

        val repeat = book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)

        assertThat(repeat).isEqualTo(first)
        assertThat(store.all()).hasSize(3)
    }

    @Test
    fun `refuses a second specced call with other values and writes no row until the steer mark is set`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.moveToGrilling("alpha-1")
        book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)

        val refusal = assertThrows<StateMoveInvalid> {
            book.moveToSpecced("alpha-1", "https://example.test/brief/2", 12)
        }

        assertThat(refusal.error.code).isEqualTo("state-move-invalid")
        assertThat(store.all()).hasSize(3)
        assertThat(isSteered(book.read("alpha-1")!!)).isFalse()
    }

    @Test
    fun `closes a request with an end reason and keeps each earlier row`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.moveToGrilling("alpha-1")
        book.moveToSpecced("alpha-1", "https://example.test/brief/1", 11)

        val closed = book.close("alpha-1", "vetoed", "The owner vetoed it.")

        assertThat(closed?.state).isEqualTo("closed")
        assertThat(closed?.endReason).isEqualTo("vetoed")
        assertThat(closed?.note).isEqualTo("The owner vetoed it.")
        assertThat(store.all().map { it.key to it.state })
            .containsExactly(
                "alpha-1" to "received",
                "alpha-1" to "grilling",
                "alpha-1" to "specced",
                "alpha-1" to "closed",
            )
        assertThat(store.all().last().note).isEqualTo("The owner vetoed it.")
    }

    @Test
    fun `returns the request and writes no row for a repeat close with the same reason and the same note`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        val first = book.close("alpha-1", "vetoed", "The owner vetoed it.")

        val repeat = book.close("alpha-1", "vetoed", "The owner vetoed it.")

        assertThat(repeat).isEqualTo(first)
        assertThat(store.all()).hasSize(2)
    }

    @Test
    fun `refuses a second close with another reason or another note with state-move-invalid and writes no row`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.close("alpha-1", "vetoed", "The owner vetoed it.")

        val otherReason = assertThrows<StateMoveInvalid> { book.close("alpha-1", "duplicate", "The owner vetoed it.") }
        val otherNote = assertThrows<StateMoveInvalid> { book.close("alpha-1", "vetoed", "Another note.") }

        assertThat(otherReason.error.code).isEqualTo("state-move-invalid")
        assertThat(otherNote.error.code).isEqualTo("state-move-invalid")
        assertThat(store.all()).hasSize(2)
    }

    @Test
    fun `holds a null note for a close call with no note`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))

        val closed = book.close("alpha-1", "duplicate", null)

        assertThat(closed?.note).isNull()
        assertThat(store.all().last().note).isNull()
    }

    @Test
    fun `closes a request from each open state and refuses closing a closed request`() {
        book.create(draft("alpha", "https://example.test/alpha/1"))
        book.create(draft("alpha", "https://example.test/alpha/2"))
        book.create(draft("alpha", "https://example.test/alpha/3"))
        store.append(Request("alpha-4", "An idea", "alpha", "https://example.test/alpha/4", state = "delivering"))

        assertThat(book.close("alpha-1", "duplicate", null)?.state).isEqualTo("closed")
        book.moveToGrilling("alpha-2")
        assertThat(book.close("alpha-2", "does-not-fit", null)?.state).isEqualTo("closed")
        book.moveToGrilling("alpha-3")
        book.moveToSpecced("alpha-3", "https://example.test/brief/3", 3)
        assertThat(book.close("alpha-3", "superseded", null)?.state).isEqualTo("closed")
        assertThat(book.close("alpha-4", "vetoed", null)?.state).isEqualTo("closed")
        val refusal = assertThrows<StateMoveInvalid> { book.close("alpha-1", "vetoed", null) }

        assertThat(refusal.error.code).isEqualTo("state-move-invalid")
        assertThat(store.all().filter { it.key == "alpha-4" }.map { it.state })
            .containsExactly("delivering", "closed")
    }

    @Test
    fun `refuses closing a live request with state-move-invalid and writes no row`() {
        store.append(Request("alpha-1", "An idea", "alpha", "https://example.test/alpha/1", state = "live"))

        val refusal = assertThrows<StateMoveInvalid> { book.close("alpha-1", "vetoed", null) }

        assertThat(refusal.error.code).isEqualTo("state-move-invalid")
        assertThat(store.all().map { it.state }).containsExactly("live")
    }

    @Test
    fun `returns null for a move of a key that no request holds`() {
        assertThat(book.moveToGrilling("missing-1")).isNull()
        assertThat(book.moveToSpecced("missing-1", "https://example.test/brief/1", 1)).isNull()
        assertThat(book.close("missing-1", "vetoed", null)).isNull()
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
