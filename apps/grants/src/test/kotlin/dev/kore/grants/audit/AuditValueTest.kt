package dev.kore.grants.audit

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class AuditValueTest {
    @Test
    fun `a line feed in a value is written as an escape, so the audit line stays one line`() {
        assertEquals("service-b\\u000aforged", auditValue("service-b\nforged"))
    }

    @Test
    fun `a carriage return in a value is written as an escape`() {
        assertEquals("reviewer\\u000db", auditValue("reviewer\rb"))
    }

    @Test
    fun `a line separator and a paragraph separator in a value are written as escapes`() {
        assertEquals("a\\u2028b\\u2029c", auditValue("a\u2028b\u2029c"))
    }

    @Test
    fun `a value with no control character is written as it is`() {
        assertEquals("reviewer-b", auditValue("reviewer-b"))
    }
}
