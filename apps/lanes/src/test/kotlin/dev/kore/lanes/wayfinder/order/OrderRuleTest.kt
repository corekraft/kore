package dev.kore.lanes.wayfinder.order

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OrderRuleTest {
    @Test
    fun `orders slices by issue number, lowest first`() {
        assertThat(LowestIssueFirst().order(listOf("10", "9", "2"))).containsExactly("2", "9", "10")
    }

    @Test
    fun `puts slices with no issue number after the numbered ones, in text order`() {
        assertThat(LowestIssueFirst().order(listOf("write-example", "3", "define-kinds")))
            .containsExactly("3", "define-kinds", "write-example")
    }
}
