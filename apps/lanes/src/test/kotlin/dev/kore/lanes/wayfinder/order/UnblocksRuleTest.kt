package dev.kore.lanes.wayfinder.order

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class UnblocksRuleTest {
    @Test
    fun `puts the slice that more open slices wait for before a lower number`() {
        val counts = WaitCounts { slice -> if (slice == "5") 2 else 0 }

        assertThat(UnblocksRule().order(listOf("1", "5"), counts)).containsExactly("5", "1")
    }

    @Test
    fun `keeps the order it was given when two slices have the same waiting work`() {
        val counts = WaitCounts { 1 }

        assertThat(UnblocksRule().order(listOf("9", "2"), counts)).containsExactly("9", "2")
    }

    @Test
    fun `puts the slice with the most waiting work first, even when it has the highest number`() {
        val counts = WaitCounts { slice -> when (slice) { "9" -> 3; "2" -> 1; else -> 0 } }

        assertThat(UnblocksRule().order(listOf("1", "2", "9"), counts)).containsExactly("9", "2", "1")
    }
}
