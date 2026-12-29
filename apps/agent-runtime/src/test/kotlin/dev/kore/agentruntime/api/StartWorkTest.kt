package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.START_FILE_LIMIT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class StartWorkTest {
    @Test
    fun `reads a ticket and a brief, and gives the state as empty text when it is absent`() {
        val work = StartWork.of(mapOf("ticket" to 1234, "brief" to "Fix the sign-in page."))

        assertEquals(1234, work.ticket)
        assertEquals("Fix the sign-in page.", work.brief)
        assertEquals("", work.state)
    }

    @Test
    fun `refuses a ticket that is not a positive whole number and names the field ticket`() {
        listOf(0, -4, "1234", 1.5).forEach { ticket ->
            val refused = assertThrows(FieldInvalid::class.java) {
                StartWork.of(mapOf("ticket" to ticket, "brief" to "Do it."))
            }

            assertEquals("ticket", refused.field)
        }
    }

    @Test
    fun `refuses a brief over the size limit and names the field brief and the limit`() {
        val refused = assertThrows(FieldInvalid::class.java) {
            StartWork.of(mapOf("ticket" to 1, "brief" to "a".repeat(START_FILE_LIMIT + 1)))
        }

        assertEquals("brief", refused.field)
        assertFalse(refused.message.orEmpty().contains("a".repeat(20)))
        assertEquals(true, refused.message.orEmpty().contains("$START_FILE_LIMIT bytes"))
    }

    @Test
    fun `refuses a state over the size limit and names the field state`() {
        val refused = assertThrows(FieldInvalid::class.java) {
            StartWork.of(mapOf("ticket" to 1, "brief" to "Do it.", "state" to "s".repeat(START_FILE_LIMIT + 1)))
        }

        assertEquals("state", refused.field)
    }

    @Test
    fun `refuses an empty brief`() {
        val refused = assertThrows(FieldInvalid::class.java) {
            StartWork.of(mapOf("ticket" to 1, "brief" to "   "))
        }

        assertEquals("brief", refused.field)
    }

    @Test
    fun `refuses a field that the work object does not take, and names it`() {
        val refused = assertThrows(FieldInvalid::class.java) {
            StartWork.of(mapOf("ticket" to 1, "brief" to "Do it.", "branch" to "main"))
        }

        assertEquals("branch", refused.field)
    }

    @Test
    fun `refuses a brief that holds a secret form, without printing the secret`() {
        val secret = "gh" + "p_" + "a".repeat(36)

        val refused = assertThrows(FieldInvalid::class.java) {
            StartWork.of(mapOf("ticket" to 1, "brief" to "Use $secret to log in."))
        }

        assertEquals("brief", refused.field)
        assertFalse(refused.message.orEmpty().contains(secret))
    }
}
