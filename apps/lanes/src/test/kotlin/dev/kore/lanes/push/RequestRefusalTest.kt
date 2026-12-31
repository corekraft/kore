package dev.kore.lanes.push

import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class RequestRefusalTest {
    private val now: Instant = Instant.parse("2026-12-23T12:00:00Z")
    private val validLink = "https://github.com/corekraft/kore/issues/8291"

    private fun request(
        key: String,
        station: Station,
        title: String = "Request $key",
        link: String = validLink,
    ) = SourceRequest(
        product = "undercurrent",
        key = key,
        title = title,
        link = link,
        station = station,
        enteredAt = null,
    )

    private fun builtOf(requests: List<SourceRequest>): SubjectBuild.Built {
        val outcome = buildSubject("undercurrent", requests, now)
        assertThat(outcome).isInstanceOf(SubjectBuild.Built::class.java)
        return outcome as SubjectBuild.Built
    }

    @Test
    fun `replaces a request title that holds a joined token with its number, and keeps every other request`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val built =
            builtOf(
                listOf(
                    request("7", Station.LIVE, title = "Fix $token"),
                    request("8", Station.LIVE, title = "Show the run age"),
                ),
            )

        assertThat(built.subject.requests.map { it.key to it.title })
            .containsExactlyInAnyOrder("7" to "#7: title not shown", "8" to "Show the run age")
        assertThat(built.subject.toJson()).doesNotContain(token)
    }

    @Test
    fun `names the request in a notice when its title is replaced, and names no token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val built = builtOf(listOf(request("7", Station.LIVE, title = "Fix $token")))

        assertThat(built.notices)
            .containsExactly(
                "The title of the request at $validLink (key `7`) is not shown. The subject holds `#7: title not shown` in its place. " +
                    "Remove the secret-like text from the title, or give a title of 1 to $MAX_TITLE_CHARACTERS characters without it, then push again.",
            )
        assertThat(built.notices.single()).doesNotContain(token)
    }

    @Test
    fun `replaces a request title that holds an at sign with its number`() {
        val built = builtOf(listOf(request("9", Station.LIVE, title = "Bump @types/node")))

        assertThat(built.subject.requests.single().title).isEqualTo("#9: title not shown")
    }

    @Test
    fun `replaces a request title that holds a PEM begin marker with its number`() {
        val built = builtOf(listOf(request("10", Station.LIVE, title = "Paste -----BEGIN KEY----- here")))

        assertThat(built.subject.requests.single().title).isEqualTo("#10: title not shown")
    }

    @Test
    fun `replaces an empty request title with its number`() {
        val built = builtOf(listOf(request("11", Station.LIVE, title = "")))

        assertThat(built.subject.requests.single().title).isEqualTo("#11: title not shown")
    }

    @Test
    fun `leaves out a request whose key is longer than 60 characters and keeps the other requests, without echoing the key`() {
        val longKey = "k".repeat(61)
        val built = builtOf(listOf(request(longKey, Station.LIVE, title = "Show the run age"), request("2", Station.LIVE)))

        assertThat(built.subject.requests.map { it.key }).containsExactly("2")
        assertThat(built.notices).hasSize(1)
        assertThat(built.notices.single())
            .doesNotContain(longKey)
            .contains("\"Show the run age\"")
            .contains("1 to 60 characters")
    }

    @Test
    fun `leaves out a request whose link is longer than 80 characters, and names it by its key in the notice`() {
        val longLink = "https://github.com/corekraft/kore/issues/" + "1".repeat(60)
        val built = builtOf(listOf(request("8", Station.LIVE, link = longLink), request("2", Station.LIVE)))

        assertThat(built.subject.requests.map { it.key }).containsExactly("2")
        assertThat(built.notices.single()).contains("`8`").contains("80")
    }

    @Test
    fun `leaves out a request whose link is not a GitHub issue, and names it by its key and title in the notice`() {
        val built =
            builtOf(
                listOf(
                    request("8", Station.LIVE, title = "Show the run age", link = "https://example.com/issues/8"),
                    request("2", Station.LIVE),
                ),
            )

        assertThat(built.subject.requests.map { it.key }).containsExactly("2")
        assertThat(built.notices.single()).contains("`8`").contains("Show the run age")
    }

    @Test
    fun `keeps a left-out request in its station count`() {
        val built =
            builtOf(
                listOf(
                    request("8", Station.LIVE, link = "https://example.com/issues/8"),
                    request("2", Station.GRILLING),
                ),
            )

        assertThat(built.subject.stations).isEqualTo(LaneStations(received = 0, grilling = 1, specced = 0, delivering = 0, live = 1))
    }

    @Test
    fun `builds the subject with no request when every request is left out, with one notice for each`() {
        val built =
            builtOf(
                listOf(
                    request("8", Station.LIVE, link = "https://example.com/issues/8"),
                    request("9", Station.LIVE, link = "https://example.com/issues/9"),
                ),
            )

        assertThat(built.subject.requests).isEmpty()
        assertThat(built.notices).hasSize(2)
    }

    @Test
    fun `gives no notice for requests that Lanes accepts as they are`() {
        val built = builtOf(listOf(request("1", Station.LIVE), request("2", Station.GRILLING)))

        assertThat(built.notices).isEmpty()
    }

    @Test
    fun `replaces a request title that holds a gho, ghu, ghs or ghr token with its number`() {
        for (prefix in listOf("gho_", "ghu_", "ghs_", "ghr_")) {
            val token = prefix + "0123456789abcdefABCDwxyz"
            val built = builtOf(listOf(request("14", Station.LIVE, title = "Fix $token")))

            assertThat(built.subject.requests.single().title).describedAs(prefix).isEqualTo("#14: title not shown")
            assertThat(built.subject.toJson()).describedAs(prefix).doesNotContain(token)
        }
    }

    @Test
    fun `leaves out a request with an invalid link and a token in its title, and its notice echoes neither the title nor the token`() {
        val token = listOf("ghs", "0123456789abcdefABCDwxyz").joinToString("_")
        val title = "Fix $token"
        val built =
            builtOf(
                listOf(
                    request("15", Station.LIVE, title = title, link = "https://example.com/issues/8"),
                    request("2", Station.LIVE),
                ),
            )

        assertThat(built.subject.requests.map { it.key }).containsExactly("2")
        assertThat(built.notices.single())
            .contains("`15`")
            .doesNotContain(title)
            .doesNotContain(token)
    }

    @Test
    fun `replaces a request title that holds an AWS key id or a JSON web token with its number`() {
        val keyId = listOf("AKIA", "IOSFODNN7EXAMPLE").joinToString("")
        val jwt =
            listOf(
                listOf("ey", "JhbGciOiJIUzI1NiJ9"),
                listOf("ey", "JzdWIiOiIxMjM0In0"),
                listOf("abcdefghij", "0123456789"),
            ).joinToString(".") { it.joinToString("") }

        for (secret in listOf(keyId, jwt)) {
            val built = builtOf(listOf(request("16", Station.LIVE, title = "Paste $secret here")))

            assertThat(built.subject.requests.single().title).describedAs(secret).isEqualTo("#16: title not shown")
            assertThat(built.subject.toJson()).describedAs(secret).doesNotContain(secret)
        }
    }

    @Test
    fun `names the request by its title when its key and its link are both invalid, without echoing the key`() {
        val longKey = "k".repeat(61)
        val built =
            builtOf(
                listOf(
                    request(longKey, Station.LIVE, title = "Show the run age", link = "https://example.com/issues/8"),
                    request("2", Station.LIVE),
                ),
            )

        assertThat(built.subject.requests.map { it.key }).containsExactly("2")
        assertThat(built.notices.single())
            .contains("\"Show the run age\"")
            .doesNotContain("a request with an invalid link")
            .doesNotContain(longKey)
    }

    @Test
    fun `names no title that holds a token when the key is too long and the link is invalid`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Fix $token"
        val longKey = "k".repeat(61)
        val built =
            builtOf(
                listOf(
                    request(longKey, Station.LIVE, title = title, link = "https://example.com/issues/8"),
                    request("2", Station.LIVE),
                ),
            )

        assertThat(built.notices.single())
            .contains("a request with an invalid link")
            .doesNotContain(title)
            .doesNotContain(token)
            .doesNotContain(longKey)
    }

    @Test
    fun `gives no notice that holds a token from a request title or a request link`() {
        val titleToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val linkToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0456").joinToString("_")
        val built =
            builtOf(
                listOf(
                    request("7", Station.LIVE, title = "Fix $titleToken"),
                    request("8", Station.LIVE, link = "https://github.com/corekraft/$linkToken/issues/8"),
                ),
            )

        assertThat(built.notices).hasSize(2)
        assertThat(built.notices.joinToString("\n"))
            .doesNotContain(titleToken)
            .doesNotContain(linkToken)
    }
}
