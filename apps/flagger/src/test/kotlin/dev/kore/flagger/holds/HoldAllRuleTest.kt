package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiException
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.OffsetDateTime

class HoldAllRuleTest {
    private val now = OffsetDateTime.parse("2026-12-18T10:00:00Z")

    @Test
    fun `refuses with HOLD_ALL while a standing hold all stands`() {
        val error = assertThrows(ApiException::class.java) { judgeHoldAll(row(standing = true, checkedAt = now), now) }

        assertEquals("HOLD_ALL", error.code)
        assertEquals(409, error.status.value())
    }

    @Test
    fun `refuses with HOLD_ALL before HOLD_UNKNOWN when a standing hold all has a stale check`() {
        val stale = now.minus(Duration.ofHours(1))

        val error = assertThrows(ApiException::class.java) { judgeHoldAll(row(standing = true, checkedAt = stale), now) }

        assertEquals("HOLD_ALL", error.code)
    }

    @Test
    fun `refuses with HOLD_UNKNOWN, and asks for a retry, when no row exists`() {
        val error = assertThrows(ApiException::class.java) { judgeHoldAll(null, now) }

        assertEquals("HOLD_UNKNOWN", error.code)
        assertEquals(503, error.status.value())
        assertEquals(true, error.retry)
    }

    @Test
    fun `refuses with HOLD_UNKNOWN when the check is more than 5 minutes old`() {
        val checked = now.minus(Duration.ofMinutes(5)).minusSeconds(1)

        val error = assertThrows(ApiException::class.java) { judgeHoldAll(row(standing = false, checkedAt = checked), now) }

        assertEquals("HOLD_UNKNOWN", error.code)
    }

    @Test
    fun `accepts a check exactly 5 minutes old when no hold all stands`() {
        assertDoesNotThrow { judgeHoldAll(row(standing = false, checkedAt = now.minus(Duration.ofMinutes(5))), now) }
    }

    @Test
    fun `accepts a fresh check when no hold all stands`() {
        assertDoesNotThrow { judgeHoldAll(row(standing = false, checkedAt = now), now) }
    }

    private fun row(standing: Boolean, checkedAt: OffsetDateTime) =
        HoldAllRow(standing, now.minusDays(1), "https://github.com/corekraft/kore/issues/1923#issuecomment-1", checkedAt)
}
