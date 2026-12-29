package dev.kore.lanes.requests

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class CreateRequestParserTest {
    private val userInfo = listOf("reader", "placeholder").joinToString(":")

    @Test
    fun `reads the title, the product and the source link of a JSON object`() {
        assertThat(parseCreateRequest(body())).isEqualTo(CreateRequestDraft("An idea", "lanes", "https://example.test/i/1"))
    }

    @Test
    fun `refuses a missing body and a body that is not an object, with the code bad-request`() {
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(null) }.error.code).isEqualTo("bad-request")
        assertThat(assertThrows<RequestRefused> { parseCreateRequest("[1]") }.error.message).contains("not a JSON object")
    }

    @Test
    fun `accepts a title of 200 characters, and refuses a title of 201 or of none`() {
        assertThat(parseCreateRequest(body(title = "z".repeat(200))).title).hasSize(200)
        assertThrows<RequestRefused> { parseCreateRequest(body(title = "z".repeat(201))) }
        assertThrows<RequestRefused> { parseCreateRequest(body(title = "")) }
    }

    @Test
    fun `counts a supplementary character as one character, so a title of 200 emoji is accepted and 201 is refused`() {
        val emoji = "\uD83D\uDE00"

        assertThat(parseCreateRequest(body(title = emoji.repeat(200))).title).isEqualTo(emoji.repeat(200))
        assertThrows<RequestRefused> { parseCreateRequest(body(title = emoji.repeat(201))) }
    }

    @Test
    fun `refuses an https source link that names no host, with or without credentials`() {
        for (sourceLink in listOf("https:$userInfo@example.test/i/1", "https:/i/1")) {
            val refusal = assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = sourceLink)) }

            assertThat(refusal.error.message).describedAs("the refusal of $sourceLink").contains("https")
        }
    }

    @Test
    fun `refuses a title that holds a token, and names the kind of refusal`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        val refusal = assertThrows<RequestRefused> { parseCreateRequest(body(title = "use $token")) }

        assertThat(refusal.error.message).contains("token-shape")
    }

    @Test
    fun `refuses a product that is not a slug, and a source link without a scheme`() {
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(product = "Alpha Beta")) }.error.message).contains("not a slug")
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "example.test/i/1")) }.error.message).contains("source link")
    }

    @Test
    fun `refuses a source link with any scheme but https, such as http, ftp or file`() {
        for (sourceLink in listOf("http://example.test/i/1", "ftp://example.test/i/1", "file:///srv/i.md")) {
            val refusal = assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = sourceLink)) }

            assertThat(refusal.error.message).describedAs("the refusal of $sourceLink").contains("https")
        }
    }

    @Test
    fun `refuses a source link with a user name or password, a token, or a home path, and accepts a commit link`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://" + userInfo + "@example.test/i/1")) }.error.message)
            .contains("no credentials")
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://example.test/$token")) }.error.message)
            .contains("token-shape")
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://example.test/home/agent/i.md")) }.error.message)
            .contains("private-path")
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://" + userInfo + "@my_host.test/i")) }.error.message)
            .contains("no credentials")
        val hex = "0123456789abcdef".repeat(4)
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://example.test/i?token=$hex")) }.error.message)
            .contains("token-shape")
        val commit = "https://github.com/corekraft/kore/commit/" + hex.take(40)
        assertThat(parseCreateRequest(body(sourceLink = commit)).sourceLink).isEqualTo(commit)
        assertThat(assertThrows<RequestRefused> { parseCreateRequest(body(sourceLink = "https://example.test/commit/$hex")) }.error.message)
            .contains("token-shape")
    }

    @Test
    fun `refuses a product filter that is not a slug, and a state that no request holds, and accepts none`() {
        assertThrows<RequestRefused> { checkRequestFilter(product = "Alpha Beta", state = null) }
        assertThrows<RequestRefused> { checkRequestFilter(product = null, state = "shipped") }
        checkRequestFilter(product = null, state = null)
        checkRequestFilter(product = "lanes", state = "closed")
    }

    @Test
    fun `refuses a state filter without echoing the value that was sent`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        val refusal = assertThrows<RequestRefused> { checkRequestFilter(product = null, state = token) }

        assertThat(refusal.error.message).doesNotContain(token)
        assertThat(refusal.error.message).contains("state")
    }

    private fun body(title: String = "An idea", product: String = "lanes", sourceLink: String = "https://example.test/i/1") =
        """{"title":"$title","product":"$product","sourceLink":"$sourceLink"}"""
}
