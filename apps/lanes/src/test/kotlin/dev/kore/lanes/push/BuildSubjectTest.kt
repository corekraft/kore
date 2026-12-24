package dev.kore.lanes.push

import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class BuildSubjectTest {
    private val now: Instant = Instant.parse("2026-12-23T12:00:00Z")

    private fun request(
        key: String,
        station: Station,
        title: String = "Request $key",
        link: String = "https://github.com/corekraft/kore/issues/8291",
    ) = SourceRequest(
        product = "undercurrent",
        key = key,
        title = title,
        link = link,
        station = station,
        enteredAt = null,
    )

    private fun builtOf(requests: List<SourceRequest>): LaneSubject {
        val outcome = buildSubject("undercurrent", requests, now)
        assertThat(outcome).isInstanceOf(SubjectBuild.Built::class.java)
        return (outcome as SubjectBuild.Built).subject
    }

    private fun refusedOf(requests: List<SourceRequest>): SubjectBuild.Refused {
        val outcome = buildSubject("undercurrent", requests, now)
        assertThat(outcome).isInstanceOf(SubjectBuild.Refused::class.java)
        return outcome as SubjectBuild.Refused
    }

    @Test
    fun `gives five station counts and two requests for a product with two requests`() {
        val subject = builtOf(listOf(request("1", Station.GRILLING), request("2", Station.LIVE)))

        assertThat(subject.stations).isEqualTo(LaneStations(received = 0, grilling = 1, specced = 0, delivering = 0, live = 1))
        assertThat(subject.requests).hasSize(2)
    }

    @Test
    fun `gives five zero counts for a product with no request`() {
        val subject = builtOf(emptyList())

        assertThat(subject.stations).isEqualTo(LaneStations(0, 0, 0, 0, 0))
        assertThat(subject.requests).isEmpty()
    }

    @Test
    fun `gives at most 50 requests and a count of 60 in total for sixty requests`() {
        val subject = builtOf((1..60).map { request("$it", Station.GRILLING) })

        assertThat(subject.requests).hasSize(50)
        assertThat(subject.stations.grilling).isEqualTo(60)
    }

    @Test
    fun `keeps the stations nearest to delivering when more than 50 requests are given`() {
        val received = (1..55).map { request("r$it", Station.RECEIVED) }
        val delivering = (1..5).map { request("d$it", Station.DELIVERING) }

        val subject = builtOf(received + delivering)

        assertThat(subject.requests.count { it.station == "delivering" }).isEqualTo(5)
        assertThat(subject.requests).hasSize(50)
    }

    @Test
    fun `keeps the subject within 16 KiB by leaving out the requests that come last`() {
        val big = (1..50).map { request("k$it".padEnd(60, 'x'), Station.GRILLING, title = "t".repeat(120), link = "https://github.com/corekraft/" + "x".repeat(40) + "/issues/12") }

        val subject = builtOf(big)

        assertThat(subject.toJson().toByteArray().size).isLessThanOrEqualTo(16 * 1024)
        assertThat(subject.requests.size).isLessThan(50)
        assertThat(subject.requests.map { it.key }).containsExactlyElementsOf(big.take(subject.requests.size).map { it.key })
    }

    @Test
    fun `cuts a title to 120 characters`() {
        val subject = builtOf(listOf(request("1", Station.LIVE, title = "Show the age of the run. ".repeat(10))))

        assertThat(subject.requests.single().title).hasSize(120)
    }

    @Test
    fun `refuses the whole subject when a request title holds a joined token, naming the key`() {
        val refusal = refusedOf(listOf(request("7", Station.LIVE, title = "Fix ghp_abcdefghijklmnopqrstuvwxyz0123")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("`7`")
            .contains("https://github.com/corekraft/kore/issues/8291")
            .doesNotContain("ghp_abcdefghijklmnopqrstuvwxyz0123")
    }

    @Test
    fun `refuses the whole subject when a request title holds an at sign, as the subject schema does`() {
        val refusal = refusedOf(listOf(request("9", Station.LIVE, title = "Bump @types/node")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message).contains("`9`")
    }

    @Test
    fun `refuses the whole subject when a request title holds a PEM begin marker`() {
        val refusal = refusedOf(listOf(request("10", Station.LIVE, title = "Paste -----BEGIN KEY----- here")))

        assertThat(refusal.code).isEqualTo("subject-refused")
    }

    @Test
    fun `refuses the whole subject when a request key is longer than 60 characters, without echoing the key`() {
        val longKey = "k".repeat(61)
        val refusal = refusedOf(listOf(request(longKey, Station.LIVE, title = "Show the run age")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .doesNotContain(longKey)
            .contains("\"Show the run age\"")
            .contains("https://github.com/corekraft/kore/issues/8291")
            .contains("1 to 60 characters")
    }

    @Test
    fun `refuses the whole subject when a request title holds a gho, ghu, ghs or ghr token, and builds no subject`() {
        for (prefix in listOf("gho_", "ghu_", "ghs_", "ghr_")) {
            val token = prefix + "0123456789abcdefABCDwxyz"
            val outcome = buildSubject("undercurrent", listOf(request("14", Station.LIVE, title = "Fix $token")), now)

            assertThat(outcome).describedAs(prefix).isInstanceOf(SubjectBuild.Refused::class.java)
            assertThat((outcome as SubjectBuild.Refused).message).describedAs(prefix).doesNotContain(token)
        }
    }

    @Test
    fun `refuses a title that holds a ghs token with an invalid link, without echoing the title or the token`() {
        val token = listOf("ghs", "0123456789abcdefABCDwxyz").joinToString("_")
        val title = "Fix $token"
        val refusal = refusedOf(listOf(request("15", Station.LIVE, title = title, link = "https://example.com/issues/8")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("`15`")
            .doesNotContain(title)
            .doesNotContain(token)
    }

    @Test
    fun `refuses the whole subject when a request title holds an AWS key id or a JSON web token`() {
        val keyId = listOf("AKIA", "IOSFODNN7EXAMPLE").joinToString("")
        val jwt =
            listOf(
                listOf("ey", "JhbGciOiJIUzI1NiJ9"),
                listOf("ey", "JzdWIiOiIxMjM0In0"),
                listOf("abcdefghij", "0123456789"),
            ).joinToString(".") { it.joinToString("") }

        for (secret in listOf(keyId, jwt)) {
            val refusal = refusedOf(listOf(request("16", Station.LIVE, title = "Paste $secret here")))

            assertThat(refusal.message).describedAs(secret).doesNotContain(secret)
        }
    }

    @Test
    fun `refuses the whole subject when a request title is empty, naming the key`() {
        val refusal = refusedOf(listOf(request("11", Station.LIVE, title = "")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message).contains("`11`")
    }

    @Test
    fun `refuses the whole subject when a request link is longer than 80 characters, naming the key`() {
        val longLink = "https://github.com/corekraft/kore/issues/" + "1".repeat(60)
        val refusal = refusedOf(listOf(request("8", Station.LIVE, link = longLink)))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message).contains("`8`").contains("80")
    }

    @Test
    fun `names the request by its key and its title when its link is invalid`() {
        val refusal = refusedOf(listOf(request("8", Station.LIVE, title = "Show the run age", link = "https://example.com/issues/8")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message).contains("`8`").contains("Show the run age")
    }

    @Test
    fun `names the request by its title when its key and its link are both invalid, without echoing the key`() {
        val longKey = "k".repeat(61)
        val refusal = refusedOf(listOf(request(longKey, Station.LIVE, title = "Show the run age", link = "https://example.com/issues/8")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("\"Show the run age\"")
            .doesNotContain("a request with an invalid link")
            .doesNotContain(longKey)
    }

    @Test
    fun `names no title that holds a token when the key is too long and the link is invalid`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Fix $token"
        val longKey = "k".repeat(61)
        val refusal = refusedOf(listOf(request(longKey, Station.LIVE, title = title, link = "https://example.com/issues/8")))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("a request with an invalid link")
            .doesNotContain(title)
            .doesNotContain(token)
            .doesNotContain(longKey)
    }

    @Test
    fun `stamps the subject with the time it was built, in UTC`() {
        val subject = builtOf(emptyList())

        assertThat(subject.observedAt).isEqualTo("2026-12-23T12:00:00Z")
    }
}
