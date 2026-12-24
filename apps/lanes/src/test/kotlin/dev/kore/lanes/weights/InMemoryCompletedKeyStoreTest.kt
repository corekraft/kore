package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryCompletedKeyStoreTest {
    private val keys = InMemoryCompletedKeyStore()

    @Test
    fun `keeps the change that a call completed under its key`() {
        keys.record("key-1", CompletedSetWeight("alpha", 3, "first", 0))

        assertThat(keys.find("key-1")).isEqualTo(CompletedSetWeight("alpha", 3, "first", 0))
    }

    @Test
    fun `finds no completed call for a key that never completed`() {
        assertThat(keys.find("key-never-sent")).isNull()
    }
}
