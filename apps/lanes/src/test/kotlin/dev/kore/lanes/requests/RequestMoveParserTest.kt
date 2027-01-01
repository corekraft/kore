package dev.kore.lanes.requests

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RequestMoveParserTest {
    @Test
    fun `reads a brief link and a spec issue of a JSON object`() {
        val draft = parseSpecRequest("""{"briefLink":"https://example.test/brief/1","specIssue":11}""")

        assertThat(draft).isEqualTo(SpecRequestDraft("https://example.test/brief/1", 11))
    }

    @Test
    fun `refuses a spec request with no body, no brief link or no positive spec issue`() {
        for (body in listOf(
            null,
            "[1]",
            """{"specIssue":11}""",
            """{"briefLink":"https://example.test/brief/1"}""",
            """{"briefLink":"http://example.test/brief/1","specIssue":11}""",
            """{"briefLink":"https://example.test/brief/1","specIssue":0}""",
            """{"briefLink":"https://example.test/brief/1","specIssue":"11"}""",
        )) {
            val refusal = assertThrows<RequestRefused> { parseSpecRequest(body) }

            assertThat(refusal.error.code).describedAs("code for $body").isEqualTo("bad-request")
        }
    }

    @Test
    fun `refuses a spec issue that overflows the long range with the code bad-request`() {
        val refusal = assertThrows<RequestRefused> {
            parseSpecRequest("""{"briefLink":"https://example.test/brief/1","specIssue":18446744073709551627}""")
        }

        assertThat(refusal.error.code).isEqualTo("bad-request")
    }

    @Test
    fun `reads a close reason and an optional note of a JSON object`() {
        assertThat(parseCloseRequest("""{"reason":"vetoed","note":"The owner vetoed it."}"""))
            .isEqualTo(CloseRequestDraft("vetoed", "The owner vetoed it."))
        assertThat(parseCloseRequest("""{"reason":"duplicate"}"""))
            .isEqualTo(CloseRequestDraft("duplicate", null))
    }

    @Test
    fun `refuses a close reason that is not one of the four end reasons`() {
        for (body in listOf(
            null,
            """{"note":"No reason."}""",
            """{"reason":"other"}""",
            """{"reason":"vetoed","note":7}""",
        )) {
            val refusal = assertThrows<RequestRefused> { parseCloseRequest(body) }

            assertThat(refusal.error.code).describedAs("code for $body").isEqualTo("bad-request")
        }
    }

    @Test
    fun `accepts each of the four end reasons`() {
        for (reason in listOf("duplicate", "does-not-fit", "vetoed", "superseded")) {
            assertThat(parseCloseRequest("""{"reason":"$reason"}""").reason).isEqualTo(reason)
        }
    }

    @Test
    fun `refuses a note that holds a joined token with the code bad-request`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        val refusal = assertThrows<RequestRefused> {
            parseCloseRequest("""{"reason":"vetoed","note":"use $token"}""")
        }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("token-shape")
    }

    @Test
    fun `accepts a note of 500 characters and refuses a note of 501 characters`() {
        assertThat(parseCloseRequest("""{"reason":"vetoed","note":"${"z".repeat(500)}"}""").note).hasSize(500)

        val refusal = assertThrows<RequestRefused> {
            parseCloseRequest("""{"reason":"vetoed","note":"${"z".repeat(501)}"}""")
        }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("500")
    }
}
