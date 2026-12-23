package dev.kore.agentruntime.credentials

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

fun madeUpCredential(kind: String = "oat01"): String =
    listOf("sk", "ant", kind, "Ab3_x-".repeat(8)).joinToString("-")

private fun mask(value: String) = "*".repeat(value.length)

class ClaudeCredentialFormsTest {
    private fun redacted(text: String) = ClaudeCredentialForms.redact(text.toByteArray())

    @Test
    fun `removes each known kind of Claude credential and keeps the rest of the text`() {
        listOf("api03", "admin01", "oat01", "ort01").forEach { kind ->
            val value = madeUpCredential(kind)

            val result = redacted("""{"token":"$value","next":1}""")

            assertEquals("""{"token":"${mask(value)}","next":1}""", result.content.decodeToString(), kind)
            assertEquals(1, result.hits, kind)
        }
    }

    @Test
    fun `removes each value, also one that follows other text with no break`() {
        val first = madeUpCredential("oat01")
        val second = madeUpCredential("ort01")

        val result = redacted("KEY$first then $second")

        assertEquals("KEY${mask(first)} then ${mask(second)}", result.content.decodeToString())
        assertEquals(2, result.hits)
    }

    @Test
    fun `keeps each other byte of binary content, so its length stays`() {
        val value = madeUpCredential()
        val head = byteArrayOf(0, -1, -128, 10)
        val tail = byteArrayOf(-61, 0, 127)

        val result = ClaudeCredentialForms.redact(head + value.toByteArray() + tail)

        assertArrayEquals(head + mask(value).toByteArray() + tail, result.content)
    }

    @Test
    fun `removes a token field of the credential file, also one that a transcript escapes`() {
        val value = "r".repeat(40)

        listOf("""{"refreshToken": "$value"}""", """{\"accessToken\":\"$value\"}""").forEach { text ->
            val result = redacted(text)

            assertEquals(text.replace(value, mask(value)), result.content.decodeToString())
            assertEquals(1, result.hits, text)
        }
    }

    @Test
    fun `finds the sign-in object of the credential file, and a key of a kind that no source names`() {
        val unknownKind = listOf("sk", "ant", "x".repeat(20)).joinToString("-")

        listOf("""{"claudeAiOauth": {"expiresAt": 1}}""", """{\"claudeAiOauth\":{}}""", unknownKind).forEach {
            assertTrue(ClaudeCredentialForms.foundIn(it.toByteArray()), it)
        }
    }

    @Test
    fun `keeps text that names a credential and holds none`() {
        val prefix = listOf("sk", "ant", "").joinToString("-")
        val text = """A key starts with $prefix or ${prefix}api03-... and the file has {"accessToken": ""}"""

        val result = redacted(text)

        assertEquals(text, result.content.decodeToString())
        assertEquals(0, result.hits)
    }

    @Test
    fun `refuses a push that holds a value in a content, and names the file and no value`() {
        val value = madeUpCredential()

        val refused = assertThrows(CredentialFound::class.java) {
            ClaudeCredentialScan.requireCleanPush(
                mapOf("README.md" to "clean".toByteArray(), "src/Env.kt" to "key=$value".toByteArray()),
            )
        }

        assertEquals(listOf("the content of src/Env.kt"), refused.places)
        assertFalse(refused.message!!.contains(value))
    }

    @Test
    fun `refuses a push that holds a value in a path, and does not repeat the value`() {
        val value = madeUpCredential()

        val refused = assertThrows(CredentialFound::class.java) {
            ClaudeCredentialScan.requireCleanPush(mapOf("notes/$value.txt" to ByteArray(0)))
        }

        assertEquals(listOf("the path notes/${mask(value)}.txt"), refused.places)
        assertFalse(refused.message!!.contains(value))
    }

    @Test
    fun `refuses a comment that holds a value, and says what to do`() {
        val value = madeUpCredential()

        val refused = assertThrows(CredentialFound::class.java) {
            ClaudeCredentialScan.requireCleanComment("the run printed $value")
        }

        assertEquals(
            "blocked: a Claude credential is in the comment, so nothing is sent; stop the lane and " +
                "ask the owner to end that session in the account settings",
            refused.message,
        )
    }

    @Test
    fun `passes a push and a comment that hold no credential`() {
        assertDoesNotThrow { ClaudeCredentialScan.requireCleanPush(mapOf("a.txt" to "a".toByteArray())) }
        assertDoesNotThrow { ClaudeCredentialScan.requireCleanComment("done") }
    }
}
