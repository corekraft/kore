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

    private val readAt: Instant = Instant.parse("2026-12-23T11:50:00Z")
    private val linkOf8291 = "https://github.com/corekraft/kore/issues/8291"

    private fun item(title: String = "Work item", link: String = linkOf8291) = SourceItem(title = title, link = link)

    private fun blockerOf(
        title: String = "Blocked item",
        link: String = linkOf8291,
        blockerLink: String = "https://github.com/corekraft/kore/issues/8000",
        blockerProduct: String = "undercurrent",
    ) = SourceBlocker(title = title, link = link, blockerLink = blockerLink, blockerProduct = blockerProduct)

    private fun builtWith(fields: SourceFields): LaneSubject {
        val outcome = buildSubject("undercurrent", emptyList(), now, fields)
        assertThat(outcome).isInstanceOf(SubjectBuild.Built::class.java)
        return (outcome as SubjectBuild.Built).subject
    }

    private fun refusedWith(fields: SourceFields): SubjectBuild.Refused {
        val outcome = buildSubject("undercurrent", emptyList(), now, fields)
        assertThat(outcome).isInstanceOf(SubjectBuild.Refused::class.java)
        return outcome as SubjectBuild.Refused
    }

    @Test
    fun `gives no list for a source that Lanes did not read`() {
        val subject = builtWith(SourceFields())

        assertThat(subject.currentWork).isNull()
        assertThat(subject.blockers).isNull()
        assertThat(subject.asks).isNull()
        assertThat(subject.pullRequests).isNull()
    }

    @Test
    fun `gives an empty list with a total of 0 for a source that Lanes read and found no item`() {
        val subject = builtWith(SourceFields(currentWork = emptyList(), fieldsReadAt = readAt))

        assertThat(subject.currentWork).isEqualTo(LaneList(total = 0, items = emptyList<LaneItem>()))
    }

    @Test
    fun `keeps the true total of current work that is cut to its limit of 10 items`() {
        val subject = builtWith(SourceFields(currentWork = (1..12).map { item("Work $it") }, fieldsReadAt = readAt))

        assertThat(subject.currentWork?.total).isEqualTo(12)
        assertThat(subject.currentWork?.items?.map { it.title }).containsExactlyElementsOf((1..10).map { "Work $it" })
    }

    @Test
    fun `cuts pull requests to 10, blockers to 5 and asks to 5, and keeps each true total`() {
        val subject =
            builtWith(
                SourceFields(
                    pullRequests = (1..11).map { item("Pull $it") },
                    blockers = (1..6).map { blockerOf("Blocked $it") },
                    asks = (1..7).map { item("Ask $it") },
                    fieldsReadAt = readAt,
                ),
            )

        assertThat(subject.pullRequests?.total).isEqualTo(11)
        assertThat(subject.pullRequests?.items).hasSize(10)
        assertThat(subject.blockers?.total).isEqualTo(6)
        assertThat(subject.blockers?.items).hasSize(5)
        assertThat(subject.asks?.total).isEqualTo(7)
        assertThat(subject.asks?.items).hasSize(5)
    }

    @Test
    fun `cuts a list item title to 80 characters`() {
        val subject = builtWith(SourceFields(asks = listOf(item("Ask. ".repeat(50))), fieldsReadAt = readAt))

        assertThat(subject.asks?.items?.single()?.title).hasSize(80)
    }

    @Test
    fun `gives the time that the lists were read, in UTC, as fieldsReadAt`() {
        val subject = builtWith(SourceFields(asks = emptyList(), fieldsReadAt = readAt))

        assertThat(subject.fieldsReadAt).isEqualTo("2026-12-23T11:50:00Z")
    }

    @Test
    fun `refuses the subject when a list is given with no fieldsReadAt, and names fieldsReadAt`() {
        val withoutTime =
            listOf(
                SourceFields(currentWork = listOf(item())),
                SourceFields(blockers = listOf(blockerOf())),
                SourceFields(asks = emptyList()),
                SourceFields(pullRequests = listOf(item())),
            )

        for (fields in withoutTime) {
            val refusal = refusedWith(fields)

            assertThat(refusal.code).describedAs(fields.toString()).isEqualTo("subject-refused")
            assertThat(refusal.message).describedAs(fields.toString()).contains("fieldsReadAt")
        }
    }

    @Test
    fun `gives the blocker its blocking issue and its blocking product`() {
        val subject = builtWith(SourceFields(blockers = listOf(blockerOf()), fieldsReadAt = readAt))

        assertThat(subject.blockers?.items?.single()).isEqualTo(
            LaneBlocker(
                title = "Blocked item",
                link = linkOf8291,
                blockerLink = "https://github.com/corekraft/kore/issues/8000",
                blockerProduct = "undercurrent",
            ),
        )
    }

    @Test
    fun `accepts an ask with a joined token in its title, replaces the title with a neutral one, and keeps the link and total`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")

        val subject = builtWith(SourceFields(asks = listOf(item(title = "Ask for $token")), fieldsReadAt = readAt))

        assertThat(subject.asks?.total).isEqualTo(1)
        assertThat(subject.asks?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `refuses the subject when a pull request link is not a GitHub issue or pull request under corekraft`() {
        val refusal =
            refusedWith(
                SourceFields(pullRequests = listOf(item(title = "Open pull request", link = "https://example.com/pull/8")), fieldsReadAt = readAt),
            )

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("\"Open pull request\"")
            .contains("https://github.com/corekraft/<repo>/issues/<number>")
    }

    @Test
    fun `accepts an ask with an empty title, replaces it with a neutral one, and keeps the link and total`() {
        val subject = builtWith(SourceFields(asks = listOf(item(title = "")), fieldsReadAt = readAt))

        assertThat(subject.asks?.total).isEqualTo(1)
        assertThat(subject.asks?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `accepts a current work item with a joined token in its title, replaces the title with a neutral one, and keeps the link and total`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")

        val subject = builtWith(SourceFields(currentWork = listOf(item(title = "Work on $token")), fieldsReadAt = readAt))

        assertThat(subject.currentWork?.total).isEqualTo(1)
        assertThat(subject.currentWork?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `accepts a blocker with a joined token in its title, replaces the title with a neutral one, and keeps the link and total`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")

        val subject = builtWith(SourceFields(blockers = listOf(blockerOf(title = "Blocked by $token")), fieldsReadAt = readAt))

        assertThat(subject.blockers?.total).isEqualTo(1)
        assertThat(subject.blockers?.items?.single()).isEqualTo(
            LaneBlocker(
                title = "Title not shown",
                link = linkOf8291,
                blockerLink = "https://github.com/corekraft/kore/issues/8000",
                blockerProduct = "undercurrent",
            ),
        )
    }

    @Test
    fun `cuts requests before list items when the subject is over 16 KiB, and keeps every list item`() {
        val requests =
            (1..50).map { request("k$it".padEnd(60, 'x'), Station.GRILLING, title = "t".repeat(120), link = "https://github.com/corekraft/" + "x".repeat(40) + "/issues/12") }
        val currentWork = (1..3).map { item("Work $it") }

        val outcome = buildSubject("undercurrent", requests, now, SourceFields(currentWork = currentWork, fieldsReadAt = readAt))

        assertThat(outcome).isInstanceOf(SubjectBuild.Built::class.java)
        val subject = (outcome as SubjectBuild.Built).subject
        assertThat(subject.requests.size).isLessThan(50)
        assertThat(subject.currentWork).isEqualTo(LaneList(total = 3, items = currentWork.map { LaneItem(it.title, it.link) }))
    }

    @Test
    fun `refuses the subject when a blocker names a blocking link that is not a GitHub issue`() {
        val refusal = refusedWith(SourceFields(blockers = listOf(blockerOf(blockerLink = "https://example.com/issues/8")), fieldsReadAt = readAt))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message).contains("blocker")
    }

    @Test
    fun `refuses the subject when a blocker names a blocking product that the subject pattern refuses`() {
        val refusal = refusedWith(SourceFields(blockers = listOf(blockerOf(blockerProduct = "Under Current")), fieldsReadAt = readAt))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .contains("blocker")
            .contains("product")
    }

    @Test
    fun `keeps the subject within 16 KiB by cutting list items when the lists alone are too large, and keeps each true total`() {
        val longTitle = "\u0001".repeat(120)
        val fields =
            SourceFields(
                currentWork = (1..10).map { item(longTitle) },
                pullRequests = (1..10).map { item(longTitle) },
                blockers = (1..5).map { blockerOf(longTitle) },
                asks = (1..5).map { item(longTitle) },
                fieldsReadAt = readAt,
            )

        val subject = builtWith(fields)

        assertThat(subject.toJson().toByteArray().size).isLessThanOrEqualTo(16 * 1024)
        assertThat(subject.currentWork?.total).isEqualTo(10)
        assertThat(subject.pullRequests?.total).isEqualTo(10)
        assertThat(subject.blockers?.total).isEqualTo(5)
        assertThat(subject.asks?.total).isEqualTo(5)
    }

    @Test
    fun `accepts a current work item with an empty title, replaces it with a fixed title, and keeps the link and total`() {
        val fields = SourceFields(currentWork = listOf(item(title = "")), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        assertThat(subject.currentWork?.total).isEqualTo(1)
        assertThat(subject.currentWork?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `accepts an ask with a refused title that holds a token, replaces it with a fixed title, and keeps the link and total`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val fields = SourceFields(asks = listOf(item(title = "Ask for $token")), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        assertThat(subject.asks?.total).isEqualTo(1)
        assertThat(subject.asks?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `accepts a pull request with a refused title that holds an at sign, replaces it with a fixed title, and keeps the link and total`() {
        val fields = SourceFields(pullRequests = listOf(item(title = "Bump @types/node")), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        assertThat(subject.pullRequests?.total).isEqualTo(1)
        assertThat(subject.pullRequests?.items?.single()).isEqualTo(LaneItem(title = "Title not shown", link = linkOf8291))
    }

    @Test
    fun `accepts a blocker with a refused title that holds a PEM marker, replaces it with a fixed title, and keeps the link and total`() {
        val fields = SourceFields(blockers = listOf(blockerOf(title = "Paste -----BEGIN KEY----- here")), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        assertThat(subject.blockers?.total).isEqualTo(1)
        assertThat(subject.blockers?.items?.single()).isEqualTo(
            LaneBlocker(
                title = "Title not shown",
                link = linkOf8291,
                blockerLink = "https://github.com/corekraft/kore/issues/8000",
                blockerProduct = "undercurrent",
            ),
        )
    }

    @Test
    fun `cuts a list item title at a whole character when a high surrogate is at the boundary`() {
        val before79 = "x".repeat(79)
        val highSurrogate = '\uD800'
        val lowSurrogate = '\uDC00'
        val titleWithSurrogate = before79 + highSurrogate + lowSurrogate
        val fields = SourceFields(currentWork = listOf(item(title = titleWithSurrogate)), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        val title = subject.currentWork?.items?.single()?.title ?: ""
        assertThat(title).isEqualTo(before79)
        assertThat(title.toCharArray().size).isEqualTo(79)
    }

    @Test
    fun `cuts a request title at a whole character when a high surrogate is at the boundary`() {
        val before119 = "x".repeat(119)
        val highSurrogate = '\uD800'
        val lowSurrogate = '\uDC00'
        val titleWithSurrogate = before119 + highSurrogate + lowSurrogate
        val subject = builtOf(listOf(request("1", Station.LIVE, title = titleWithSurrogate)))

        val title = subject.requests.single().title
        assertThat(title).isEqualTo(before119)
        assertThat(title.toCharArray().size).isEqualTo(119)
    }

    @Test
    fun `includes both a valid item and an item with a refused title in the same list`() {
        val token = listOf("gho", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val fields =
            SourceFields(
                asks = listOf(item(title = "Valid ask"), item(title = "Invalid ask with $token")),
                fieldsReadAt = readAt,
            )

        val subject = builtWith(fields)

        assertThat(subject.asks?.total).isEqualTo(2)
        assertThat(subject.asks?.items?.map { it.title })
            .containsExactly("Valid ask", "Title not shown")
    }

    @Test
    fun `refuses a request title that holds a token without echoing the token in the error message`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Fix $token"
        val refusal = refusedOf(listOf(request("7", Station.LIVE, title = title)))

        assertThat(refusal.message).doesNotContain(token)
        assertThat(refusal.message).doesNotContain(title)
    }

    @Test
    fun `accepts a list item with a token in its title, replaces it with neutral, and the original token is not in the subject`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Fix $token"
        val subject = builtWith(SourceFields(asks = listOf(item(title = title)), fieldsReadAt = readAt))

        assertThat(subject.asks?.items?.single()?.title).isEqualTo("Title not shown")
        assertThat(subject.toJson()).doesNotContain(token)
        assertThat(subject.toJson()).doesNotContain(title)
    }

    @Test
    fun `accepts a list item with an AWS key that crosses the cut position, replaces with neutral, and no key prefix leaks`() {
        val keyId = listOf("AKIA", "IOSFODNN7EXAMPLE").joinToString("")
        val title = "x".repeat(70) + " " + keyId
        val fields = SourceFields(currentWork = listOf(item(title = title)), fieldsReadAt = readAt)

        val subject = builtWith(fields)

        val itemTitle = subject.currentWork?.items?.single()?.title ?: ""
        assertThat(itemTitle).isEqualTo("Title not shown")
        assertThat(subject.toJson()).doesNotContain("AKIA")
    }

    @Test
    fun `refuses a list item with a token in its title and an invalid link, without echoing the title or the token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Fix $token"
        val refusal = refusedWith(SourceFields(asks = listOf(item(title = title, link = "https://example.com/issues/8")), fieldsReadAt = readAt))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .doesNotContain(title)
            .doesNotContain(token)
    }

    @Test
    fun `refuses a blocker with a token in its title and an invalid link, without echoing the title or the token`() {
        val token = listOf("ghr", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val title = "Blocked by $token"
        val refusal = refusedWith(SourceFields(blockers = listOf(blockerOf(title = title, link = "https://example.com/issues/8")), fieldsReadAt = readAt))

        assertThat(refusal.code).isEqualTo("subject-refused")
        assertThat(refusal.message)
            .doesNotContain(title)
            .doesNotContain(token)
    }
}
