package dev.kore.agentruntime.transcript

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal data class FormEntry(val start: String, val sample: String)

internal val formTable: List<FormEntry> = listOf(
    FormEntry("eyj", "eyJhbGciOiJIUzI1NiJ9.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBB"),
    FormEntry("bearer", "Authorization: Bearer AAAAAAAAAAAAAAAAAAAAAAAA"),
    FormEntry("basic", "Authorization: Basic AAAAAAAAAAAAAAAAAAAAAAAA"),
    FormEntry("ghp_", "ghp_" + "A".repeat(36)),
    FormEntry("gho_", "gho_" + "A".repeat(36)),
    FormEntry("ghu_", "ghu_" + "A".repeat(36)),
    FormEntry("ghs_", "ghs_" + "A".repeat(36)),
    FormEntry("ghr_", "ghr_" + "A".repeat(36)),
    FormEntry("github_pat_", "github_pat_" + "A".repeat(60)),
    FormEntry("akia", "AKIA" + "A".repeat(16)),
    FormEntry("asia", "ASIA" + "A".repeat(16)),
    FormEntry("aiza", "AIza" + "A".repeat(35)),
    FormEntry("xox", "xoxb-" + "A".repeat(30)),
    FormEntry("sk_live", "sk_live_" + "A".repeat(24)),
    FormEntry("sk_test", "sk_test_" + "A".repeat(24)),
    FormEntry("-----begin", "-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----"),
    FormEntry("age-secret-key-1", "AGE-SECRET-KEY-1" + "A".repeat(58)),
    FormEntry("cookie", "Cookie: session=" + "A".repeat(40)),
    FormEntry("://", "https://user:" + "A".repeat(20) + "@example.invalid/x"),
    FormEntry("password", "PASSWORD=" + "A".repeat(20)),
    FormEntry("passwd", "passwd=" + "A".repeat(20)),
    FormEntry("passphrase", "passphrase=" + "A".repeat(20)),
    FormEntry("secret", "secret=" + "A".repeat(20)),
    FormEntry("token", "token=" + "A".repeat(20)),
    FormEntry("key", "key=" + "A".repeat(20)),
    FormEntry("credential", "credential=" + "A".repeat(20)),
    FormEntry("sk-ant", "sk-ant-" + "A".repeat(30)),
    FormEntry("claudeaioauth", "{\"claudeAiOauth\": {\"x\": 1}}"),
    FormEntry("accesstoken", "accesstoken=" + "A".repeat(20)),
    FormEntry("refreshtoken", "refreshtoken=" + "A".repeat(20)),
)

class TranscriptFormTableTest {
    @Test
    fun `lists every start of the filter in the form table, and no other`() {
        val tableStarts = formTable.map { it.start }

        assertEquals(TranscriptFilter.formStarts.sorted(), tableStarts.sorted())
    }

    @Test
    fun `gives each form table row a start that the sample contains`() {
        formTable.forEach { entry ->
            assertFalse(entry.start.isBlank(), "A row of the form table has no start text.")
            assertTrue(
                entry.sample.lowercase().contains(entry.start),
                "The sample of start ${entry.start} does not contain its start text.",
            )
        }
    }

    @Test
    fun `refuses a form rule that has no start`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            FormRule(Regex("(?i)tokenized"), emptyList())
        }

        assertTrue(error.message!!.contains("has no start"))
    }

    @Test
    fun `masks the made-up sample of each form table row`() {
        formTable.forEach { entry ->
            assertFalse(entry.sample.isBlank(), "The row of start ${entry.start} has no made-up sample.")
            assertTrue(
                TranscriptFilter.mask(entry.sample).contains("*"),
                "The filter does not mask the made-up sample of start ${entry.start}.",
            )
        }
    }
}
