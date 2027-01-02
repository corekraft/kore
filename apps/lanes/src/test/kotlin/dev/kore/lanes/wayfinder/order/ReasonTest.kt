package dev.kore.lanes.wayfinder.order

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ReasonTest {
    @Test
    fun `gives the sentence about the lowest number to a slice that wins by its number`() {
        assertThat(Reason.of("2", listOf("2", "9", "10")))
            .isEqualTo("No open slice blocks it, and it has the lowest number of the free slices.")
    }

    @Test
    fun `gives the sentence about text order to a slice that wins where no free slice has a number`() {
        assertThat(Reason.of("define-kinds", listOf("define-kinds", "write-example")))
            .isEqualTo("No open slice blocks it, and it comes first in text order, since no free slice has a number.")
    }

    @Test
    fun `gives the sentence about the only free slice when no other slice of the goal is free`() {
        assertThat(Reason.of("7", listOf("7")))
            .isEqualTo("No open slice blocks it, and it is the only free slice of the goal.")
    }

    @Test
    fun `keeps each sentence within 25 words`() {
        listOf(
            Reason.of("2", listOf("2", "9", "10")),
            Reason.of("define-kinds", listOf("define-kinds", "write-example")),
            Reason.of("7", listOf("7")),
        ).forEach { sentence -> assertThat(sentence.split(" ").size).isLessThanOrEqualTo(25) }
    }
}
