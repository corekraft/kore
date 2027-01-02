package dev.kore.lanes.wayfinder.order

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OrderRuleTest {
    private val noWaitingWork = WaitCounts { 0 }

    @Test
    fun `orders slices by issue number, lowest first`() {
        assertThat(LowestIssueFirst().order(listOf("10", "9", "2"), noWaitingWork)).containsExactly("2", "9", "10")
    }

    @Test
    fun `puts slices with no issue number after the numbered ones, in text order`() {
        assertThat(LowestIssueFirst().order(listOf("write-example", "3", "define-kinds"), noWaitingWork))
            .containsExactly("3", "define-kinds", "write-example")
    }
}
