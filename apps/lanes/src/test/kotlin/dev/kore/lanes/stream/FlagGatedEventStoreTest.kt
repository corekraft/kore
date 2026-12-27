package dev.kore.lanes.stream

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagGatedEventStoreTest {
    private val flagOn: (String) -> Boolean = { name -> name == "lanes-weights" }
    private val flagOff: (String) -> Boolean = { false }
    private val event = NewEvent(kind = "claim-made", product = "alpha", at = "2026-12-23T09:00:00Z", detail = emptyMap())

    @Test
    fun `stores nothing and answers nothing while the flag lanes-weights is off`() {
        val inner = InMemoryEventStore()
        val gate = FlagGatedEventStore(flagOff, inner)

        assertThat(gate.append(event)).isNull()
        assertThat(gate.after("alpha", afterId = 0L)).isEmpty()
        assertThat(inner.after("alpha", afterId = 0L)).isEmpty()
    }

    @Test
    fun `stores a repeated key once through the gate while the flag lanes-weights is on`() {
        val gate = FlagGatedEventStore(flagOn, InMemoryEventStore())
        val keyed = event.copy(key = "gate-1")

        val first = requireNotNull(gate.append(keyed))
        val second = requireNotNull(gate.append(keyed))

        assertThat(second).isEqualTo(first)
        assertThat(gate.after("alpha", afterId = 0L)).containsExactly(first)
    }

    @Test
    fun `stores and answers as the inner store while the flag lanes-weights is on`() {
        val gate = FlagGatedEventStore(flagOn, InMemoryEventStore())

        val stored = requireNotNull(gate.append(event))

        assertThat(gate.after("alpha", afterId = 0L).map { it.id }).containsExactly(stored.id)
    }
}
