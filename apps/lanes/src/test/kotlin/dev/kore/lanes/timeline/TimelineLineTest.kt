package dev.kore.lanes.timeline

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class TimelineLineTest {
    @Test
    fun `accepts a lineId of letters, digits, dots, underscores, colons and dashes up to 128 characters`() {
        val value = "event-1:rule_name.alpha-123"

        val line = line(lineId = value)

        assertThat(line.lineId).isEqualTo(value)
    }

    @Test
    fun `refuses a lineId with another character and names lineId, not the value`() {
        val value = "bad id"

        assertThatThrownBy { line(lineId = value) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("lineId")
            .hasMessageNotContaining(value)
    }

    @Test
    fun `refuses a lineId longer than 128 characters and names lineId, not the value`() {
        val value = "a".repeat(129)

        assertThatThrownBy { line(lineId = value) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("lineId")
            .hasMessageNotContaining(value)
    }

    @Test
    fun `refuses a lineId that fails the redaction check and names lineId, not the value`() {
        val value = "ghp_" + "0123456789abcdefABCDwxyz"

        assertThatThrownBy { line(lineId = value) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("lineId")
            .hasMessageNotContaining(value)
    }

    private fun line(lineId: String) =
        TimelineLine(
            lineId = lineId,
            at = Instant.parse("2026-12-23T12:00:00Z"),
            rule = "move-grilling",
            event = "ci-finished",
            before = "received",
            after = "grilling",
            result = TimelineResult.FIRED,
            text = "state moved",
        )
}
