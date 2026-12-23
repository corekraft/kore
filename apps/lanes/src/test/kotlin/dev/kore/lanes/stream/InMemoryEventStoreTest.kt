package dev.kore.lanes.stream

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryEventStoreTest {
    private val store = InMemoryEventStore()

    private fun event(product: String, kind: String = "claim-made") =
        NewEvent(kind = kind, product = product, at = "2026-12-23T09:00:00Z", detail = mapOf("claim" to "c-1"))

    @Test
    fun `gives each appended event the next id, starting at 1`() {
        val first = store.append(event("alpha"))
        val second = store.append(event("beta"))

        assertThat(first?.id).isEqualTo(1L)
        assertThat(second?.id).isEqualTo(2L)
    }

    @Test
    fun `returns only the events of the product, after the id given`() {
        store.append(event("alpha"))
        store.append(event("beta"))
        store.append(event("alpha", kind = "slot-free"))

        val later = store.after("alpha", afterId = 1L)

        assertThat(later.map { it.id }).containsExactly(3L)
        assertThat(later.single().kind).isEqualTo("slot-free")
    }

    @Test
    fun `tells a subscriber each event appended after it subscribed, until it closes the subscription`() {
        val seen = mutableListOf<Long>()
        val subscription = store.subscribe { seen += it.id }

        store.append(event("alpha"))
        subscription.close()
        store.append(event("alpha"))

        assertThat(seen).containsExactly(1L)
    }
}
