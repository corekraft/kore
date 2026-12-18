package dev.kore.flagger.holds

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class HoldInvariantsTest {
    private val start = OffsetDateTime.parse("2026-12-17T10:00:00Z")
    private val before = OffsetDateTime.parse("2026-12-17T09:00:00Z")
    private val after = OffsetDateTime.parse("2026-12-17T11:00:00Z")

    @Test
    fun `the scope all passes`() {
        HoldInvariants.requireScope("all")
    }

    @Test
    fun `a scope other than all throws and names the scope`() {
        val error = assertThrows(IllegalStateException::class.java) { HoldInvariants.requireScope("app") }

        assertTrue(error.message!!.contains("\"app\""), error.message)
    }

    @Test
    fun `a ceiling of zero passes`() {
        HoldInvariants.requireCeiling(0)
    }

    @Test
    fun `a negative ceiling throws and names the value`() {
        val error = assertThrows(IllegalStateException::class.java) { HoldInvariants.requireCeiling(-1) }

        assertTrue(error.message!!.contains("-1"), error.message)
    }

    @Test
    fun `a period ends at the check time when the check comes after its start`() {
        assertEquals(after, HoldInvariants.periodEnd(start, after))
    }

    @Test
    fun `a period ends at its start when the check comes before it`() {
        assertEquals(start, HoldInvariants.periodEnd(start, before))
    }

    @Test
    fun `a period ends at its start when the check comes at the same time`() {
        assertEquals(start, HoldInvariants.periodEnd(start, start))
    }
}
