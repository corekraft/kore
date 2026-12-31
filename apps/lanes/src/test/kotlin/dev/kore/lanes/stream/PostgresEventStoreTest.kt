package dev.kore.lanes.stream

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class PostgresEventStoreTest : EventStoreSubscriberContract() {
    override fun newStore(): EventStore = PostgresEventStore(ClaimsDatabase.migratedJdbc())

    private fun event(product: String = "alpha", key: String? = null, slot: String = "one") =
        NewEvent(
            kind = "claim-made",
            product = product,
            at = "2026-12-30T10:00:00Z",
            detail = mapOf("slot" to slot),
            key = key,
        )

    @Test
    fun `keeps each event with its kind, product, time and detail after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val stored = PostgresEventStore(jdbc).append(event())

        assertThat(PostgresEventStore(jdbc).after("alpha", 0)).containsExactly(
            StoredEvent(stored.id, "claim-made", "alpha", "2026-12-30T10:00:00Z", mapOf("slot" to "one")),
        )
    }

    @Test
    fun `gives an event after a restart a later id than the events before the restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val before = PostgresEventStore(jdbc).append(event())
        val after = PostgresEventStore(jdbc).append(event())

        assertThat(after.id).isGreaterThan(before.id)
    }

    @Test
    fun `answers a repeat of a request key with the earlier event and no second event`() {
        val store = PostgresEventStore(ClaimsDatabase.migratedJdbc())
        val first = store.append(event(key = "key-1"))

        val repeat = store.append(event(key = "key-1"))

        assertThat(repeat).isEqualTo(first)
        assertThat(store.after("alpha", 0)).hasSize(1)
    }

    @Test
    fun `gives an honest repeat with a long, a nested map and a null in the detail the earlier event`() {
        val store = PostgresEventStore(ClaimsDatabase.migratedJdbc())
        val detail = mapOf<String, Any?>("count" to 5L, "nested" to mapOf("inner" to 7L), "gone" to null)
        val first =
            store.append(
                NewEvent(kind = "claim-made", product = "alpha", at = "2026-12-30T10:00:00Z", detail = detail, key = "key-2"),
            )

        val repeat =
            store.append(
                NewEvent(kind = "claim-made", product = "alpha", at = "2026-12-30T10:00:00Z", detail = detail, key = "key-2"),
            )

        assertThat(repeat.id).isEqualTo(first.id)
        assertThat(store.after("alpha", 0)).hasSize(1)
    }

    @Test
    fun `refuses a request key that was used for an event with other content`() {
        val store = PostgresEventStore(ClaimsDatabase.migratedJdbc())
        store.append(event(key = "key-1", slot = "one"))

        assertThatThrownBy { store.append(event(key = "key-1", slot = "two")) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("The request key \"key-1\" was used for an event with other content")
    }

    @Test
    fun `drops the oldest events above the limit of kept events and keeps the newest`() {
        val store = PostgresEventStore(ClaimsDatabase.migratedJdbc(), keptLimit = 2)
        store.append(event(slot = "one"))
        store.append(event(slot = "two"))
        store.append(event(slot = "three"))

        assertThat(store.after("alpha", 0).map { it.detail["slot"] }).containsExactly("two", "three")
    }

    @Test
    fun `gives only the events of the product asked for, after the id asked for`() {
        val store = PostgresEventStore(ClaimsDatabase.migratedJdbc())
        val alpha = store.append(event(product = "alpha", slot = "one"))
        store.append(event(product = "beta", slot = "two"))
        store.append(event(product = "alpha", slot = "three"))

        assertThat(store.after("alpha", alpha.id).map { it.detail["slot"] }).containsExactly("three")
    }
}
