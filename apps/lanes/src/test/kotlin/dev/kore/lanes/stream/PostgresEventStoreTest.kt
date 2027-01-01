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
    fun `keeps every event when the count passes the old limit of 100000`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = PostgresEventStore(jdbc)
        jdbc.update(
            "INSERT INTO stream_events (kind, product, recorded_at, detail) " +
                "SELECT 'claim-made', 'alpha', '2026-12-30T10:00:00Z', jsonb_build_object('slot', 'old') " +
                "FROM generate_series(1, 100000)",
        )
        store.append(event(slot = "new"))

        val seen = mutableListOf<StoredEvent>()
        var afterId = 0L
        while (true) {
            val page = store.after("alpha", afterId)
            if (page.isEmpty()) break
            seen += page
            afterId = page.last().id
        }

        assertThat(seen.size).isEqualTo(100001)
        assertThat(seen.map { it.id }.distinct().size).isEqualTo(100001)
        assertThat(seen.last().detail["slot"]).isEqualTo("new")
    }

    @Test
    fun `holds at most the page size in an answer and gives the next page after the last id`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = PostgresEventStore(jdbc)
        jdbc.update(
            "INSERT INTO stream_events (kind, product, recorded_at, detail) " +
                "SELECT 'claim-made', 'alpha', '2026-12-30T10:00:00Z', jsonb_build_object('slot', 'old') " +
                "FROM generate_series(1, ${PostgresEventStore.PAGE_SIZE + 1})",
        )

        val first = store.after("alpha", 0)
        val next = store.after("alpha", first.last().id)

        assertThat(first.size).isEqualTo(PostgresEventStore.PAGE_SIZE)
        assertThat(first.first().id).isEqualTo(1L)
        assertThat(first.last().id).isEqualTo(PostgresEventStore.PAGE_SIZE.toLong())
        assertThat(first.zipWithNext().all { (earlier, later) -> earlier.id < later.id }).isTrue()
        assertThat(next.size).isEqualTo(1)
        assertThat(next.single().id).isEqualTo(first.last().id + 1)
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
