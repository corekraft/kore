package dev.kore.lanes.wayfinder.order

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ReasonTest {
    private val noWaitingWork = WaitCounts { 0 }

    @Test
    fun `gives the sentence about the lowest number to a slice that ties with the next free slice on waiting work`() {
        assertThat(Reason.of(listOf("2", "9", "10"), noWaitingWork))
            .isEqualTo("No open slice blocks it, and it has the lowest number among the free slices that unblock the most work.")
    }

    @Test
    fun `gives the sentence about text order to a slice that wins where no free slice has a number`() {
        assertThat(Reason.of(listOf("define-kinds", "write-example"), noWaitingWork))
            .isEqualTo("No open slice blocks it, and it comes first in text order among the free slices that unblock the most work.")
    }

    @Test
    fun `gives the sentence about the only free slice when no other slice of the goal is free`() {
        assertThat(Reason.of(listOf("7"), noWaitingWork))
            .isEqualTo("No open slice blocks it, and it is the only free slice of the goal.")
    }

    @Test
    fun `gives the sentence about the count with the plural when the slice has more waiting work than the next free slice`() {
        val counts = WaitCounts { slice -> if (slice == "5") 2 else 0 }

        assertThat(Reason.of(listOf("5", "1"), counts))
            .isEqualTo("No open slice blocks it, and 2 open slices wait for it, more than the next free slice.")
    }

    @Test
    fun `gives the sentence about the count with the singular when one open slice waits for it`() {
        val counts = WaitCounts { slice -> if (slice == "5") 1 else 0 }

        assertThat(Reason.of(listOf("5", "1"), counts))
            .isEqualTo("No open slice blocks it, and 1 open slice waits for it, more than the next free slice.")
    }

    @Test
    fun `gives the sentence about the lowest number when the next free slice waits on as much work`() {
        val counts = WaitCounts { slice -> if (slice == "5" || slice == "7") 1 else 0 }

        assertThat(Reason.of(listOf("5", "7", "1"), counts))
            .isEqualTo("No open slice blocks it, and it has the lowest number among the free slices that unblock the most work.")
    }

    @Test
    fun `keeps each sentence within 25 words`() {
        val counts = WaitCounts { slice -> if (slice == "5") 12 else 0 }
        listOf(
            Reason.of(listOf("2", "9", "10"), noWaitingWork),
            Reason.of(listOf("define-kinds", "write-example"), noWaitingWork),
            Reason.of(listOf("7"), noWaitingWork),
            Reason.of(listOf("5", "1"), counts),
        ).forEach { sentence -> assertThat(sentence.split(" ").size).isLessThanOrEqualTo(25) }
    }
}
