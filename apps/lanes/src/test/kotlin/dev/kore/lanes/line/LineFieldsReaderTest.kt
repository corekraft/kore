package dev.kore.lanes.line

import dev.kore.lanes.push.SourceFields
import dev.kore.lanes.push.SourceItem
import dev.kore.lanes.push.SubjectBuild
import dev.kore.lanes.push.buildSubject
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class LineFieldsReaderTest {
    private val start: Instant = Instant.parse("2026-12-25T10:00:00Z")
    private var clock = start
    private var flagsOn = setOf("lanes-line-fields")
    private val logged = mutableListOf<String>()

    private fun request(number: Int, product: String = "lanes") =
        SourceRequest(
            product = product,
            key = "$product-$number",
            title = "Request $number",
            link = "https://github.com/corekraft/kore/issues/$number",
            station = Station.SPECCED,
            enteredAt = null,
        )

    private fun subIssueJson(
        number: Int,
        title: String = "Sub-issue $number",
        state: String = "open",
        blockedBy: Int = 0,
        totalBlockedBy: Int = blockedBy,
    ) =
        """{"number":$number,"title":"$title","html_url":"https://github.com/corekraft/kore/issues/$number","state":"$state","labels":[],"issue_dependencies_summary":{"blocked_by":$blockedBy,"total_blocked_by":$totalBlockedBy}}"""

    private fun blockerJson(number: Int, labels: List<String>, state: String = "open", title: String = "Blocker $number") =
        """{"number":$number,"title":"$title","html_url":"https://github.com/corekraft/kore/issues/$number","state":"$state","labels":[${labels.joinToString(",") { """{"name":"$it"}""" }}]}"""

    private fun pullRequestJson(number: Int, body: String = "", title: String = "Pull request $number") =
        """{"number":$number,"title":"$title","html_url":"https://github.com/corekraft/kore/pull/$number","body":${if (body.isEmpty()) "null" else "\"$body\""}}"""

    private fun issueJson(number: Int, labels: List<String>, title: String = "Issue $number", extra: String = "") =
        """{"number":$number,"title":"$title","html_url":"https://github.com/corekraft/kore/issues/$number","labels":[${labels.joinToString(",") { """{"name":"$it"}""" }}]$extra}"""

    private fun reader(rest: LineRest) =
        LineFieldsReader(
            rest = rest,
            flags = { it in flagsOn },
            now = { clock },
            repository = "corekraft/kore",
            log = { logged += it },
        )

    private fun successfulRest(
        subIssues: Map<Int, String> = mapOf(100 to "[${subIssueJson(101, "Build the line")}]"),
        pullRequests: String = "[${pullRequestJson(200, "Refs #101", "Build the line PR")}]",
        asksReadyForHuman: String = "[]",
        asksOneWayWait: String = "[]",
        blockers: Map<Int, String> = emptyMap(),
    ): FakeLineRest =
        FakeLineRest { path ->
            when {
                path.startsWith("issues/") && "/sub_issues?" in path -> {
                    val issue = path.substringAfter("issues/").substringBefore("/sub_issues").toInt()
                    FakeLineRest.done(subIssues[issue] ?: "[]")
                }
                path.startsWith("issues/") && "/dependencies/blocked_by?" in path -> {
                    val issue = path.substringAfter("issues/").substringBefore("/dependencies/blocked_by").toInt()
                    FakeLineRest.done(blockers[issue] ?: "[]")
                }
                path.startsWith("pulls?") -> FakeLineRest.done(pullRequests)
                path.contains("labels=ready-for-human") -> FakeLineRest.done(asksReadyForHuman)
                path.contains("labels=decision:one-way-wait") -> FakeLineRest.done(asksOneWayWait)
                else -> FakeLineRest.refused("unexpected-call", "Unexpected GET $path")
            }
        }

    @Test
    fun `a pull request that names an open sub-issue gives one pull request item and one current work item`() {
        val rest = successfulRest()
        val reader = reader(rest)

        val fields = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).containsExactly(SourceItem("Build the line", "https://github.com/corekraft/kore/issues/101"))
        assertThat(fields.pullRequests).containsExactly(SourceItem("Build the line PR", "https://github.com/corekraft/kore/pull/200"))
        assertThat(fields.asks).isEmpty()
        assertThat(fields.blockers).isEmpty()
        assertThat(fields.fieldsReadAt).isEqualTo(start)
        assertThat(rest.paths).containsExactly(
            "issues/100/sub_issues?per_page=100&page=1",
            "pulls?state=open&per_page=100&page=1",
            "issues?state=open&labels=ready-for-human&per_page=100&page=1",
            "issues?state=open&labels=decision:one-way-wait&per_page=100&page=1",
        )
    }

    @Test
    fun `with the flag lanes-line-fields on the reader reads GitHub and gives the fields`() {
        val rest = successfulRest()

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).containsExactly(SourceItem("Build the line", "https://github.com/corekraft/kore/issues/101"))
        assertThat(fields.pullRequests).containsExactly(SourceItem("Build the line PR", "https://github.com/corekraft/kore/pull/200"))
        assertThat(fields.asks).isEmpty()
        assertThat(fields.blockers).isEmpty()
        assertThat(fields.fieldsReadAt).isEqualTo(start)
        assertThat(rest.paths).isNotEmpty()
    }

    @Test
    fun `with the flag lanes-line-fields off the sent subject has no new field and the read makes no call`() {
        flagsOn = setOf("lanes-view")
        val rest = successfulRest()
        val reader = reader(rest)

        val fields = reader.fieldsFor("lanes", listOf(request(100)))
        val subject = buildSubject("lanes", emptyList(), start, fields) as SubjectBuild.Built

        assertThat(fields).isEqualTo(SourceFields())
        assertThat(rest.paths).isEmpty()
        assertThat(subject.subject.toJson()).doesNotContain("currentWork", "blockers", "pullRequests", "asks", "fieldsReadAt")
    }

    @Test
    fun `a GitHub read does not hold the lock, so another caller returns while GitHub is blocked`() {
        val readStarted = CountDownLatch(1)
        val releaseRead = CountDownLatch(1)
        val rest =
            FakeLineRest { path ->
                if (path == "issues/100/sub_issues?per_page=100&page=1") {
                    readStarted.countDown()
                    releaseRead.await(5, TimeUnit.SECONDS)
                }
                FakeLineRest.done("[]")
            }
        val reader = reader(rest)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val blocked = pool.submit<SourceFields> { reader.fieldsFor("lanes", listOf(request(100))) }
            assertThat(readStarted.await(5, TimeUnit.SECONDS)).isTrue()
            val second = pool.submit<SourceFields> { reader.fieldsFor("lanes", listOf(request(100))) }

            val fields = second.get(5, TimeUnit.SECONDS)

            assertThat(fields).isEqualTo(SourceFields())
            assertThat(blocked.isDone).isFalse()
        } finally {
            releaseRead.countDown()
            pool.shutdown()
            if (!pool.awaitTermination(5, TimeUnit.SECONDS)) pool.shutdownNow()
        }
    }

    @Test
    fun `a second push in the same hour makes no new call and a push after 60 minutes reads again`() {
        val rest = successfulRest()
        val reader = reader(rest)

        val first = reader.fieldsFor("lanes", listOf(request(100)))
        val callsAfterFirst = rest.paths.toList()
        clock = start.plus(Duration.ofMinutes(59))
        val second = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(second).isEqualTo(first)
        assertThat(rest.paths).isEqualTo(callsAfterFirst)

        clock = start.plus(Duration.ofMinutes(60))
        reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(rest.paths).hasSize(callsAfterFirst.size * 2)
    }

    @Test
    fun `a failed page keeps the last answer, gives no empty list and keeps the time of that answer`() {
        val initial =
            successfulRest(
                subIssues = mapOf(100 to "[${subIssueJson(101, "Build the line")}]"),
                pullRequests = "[${pullRequestJson(200, "Refs #101", "Build the line PR")}]",
            )
        var failPullsPageTwo = false
        val rest =
            FakeLineRest { path ->
                when {
                    path.startsWith("issues/") && "/sub_issues?" in path -> initial.get(path)
                    path.contains("labels=ready-for-human") -> FakeLineRest.done("[]")
                    path.contains("labels=decision:one-way-wait") -> FakeLineRest.done("[]")
                    path == "pulls?state=open&per_page=100&page=1" ->
                        if (failPullsPageTwo) {
                            FakeLineRest.done("[" + (1..100).joinToString(",") { pullRequestJson(1000 + it) } + "]")
                        } else {
                            FakeLineRest.done("[${pullRequestJson(200, "Refs #101", "Build the line PR")}]")
                        }
                    path == "pulls?state=open&per_page=100&page=2" -> FakeLineRest.refused()
                    else -> FakeLineRest.refused("unexpected-call", "Unexpected GET $path")
                }
            }
        val reader = reader(rest)
        val first = reader.fieldsFor("lanes", listOf(request(100)))

        failPullsPageTwo = true
        clock = start.plus(Duration.ofMinutes(60))
        val afterFailure = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(afterFailure).isEqualTo(first)
        assertThat(afterFailure.currentWork).isNotEmpty()
        assertThat(afterFailure.pullRequests).isNotEmpty()
        assertThat(afterFailure.fieldsReadAt).isEqualTo(start)
        assertThat(rest.paths).contains("pulls?state=open&per_page=100&page=2")
    }

    @Test
    fun `a failed first read gives no list instead of an empty list`() {
        val rest = FakeLineRest { FakeLineRest.refused() }
        val reader = reader(rest)

        val fields = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(fields).isEqualTo(SourceFields())
        assertThat(fields.currentWork).isNull()
        assertThat(fields.pullRequests).isNull()
        assertThat(fields.asks).isNull()
    }

    @Test
    fun `makes no call while the flag lanes-line-fields is off`() {
        flagsOn = emptySet()
        val rest = successfulRest()
        val reader = reader(rest)

        val fields = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(fields).isEqualTo(SourceFields())
        assertThat(rest.paths).isEmpty()
    }

    @Test
    fun `with the flag lanes-line-fields off a saved answer is not returned`() {
        val rest = successfulRest()
        val reader = reader(rest)
        val saved = reader.fieldsFor("lanes", listOf(request(100)))
        assertThat(saved.currentWork).isNotEmpty()
        val callsAfterRead = rest.paths.toList()
        flagsOn = emptySet()

        val fields = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(fields).isEqualTo(SourceFields())
        assertThat(rest.paths).isEqualTo(callsAfterRead)
    }

    @Test
    fun `after the flag goes on again an answer older than one round is not returned`() {
        var failing = false
        val passing = successfulRest()
        val rest = FakeLineRest { path -> if (failing) FakeLineRest.refused() else passing.get(path) }
        val reader = reader(rest)
        val saved = reader.fieldsFor("lanes", listOf(request(100)))
        assertThat(saved.currentWork).isNotEmpty()
        failing = true
        clock = start.plus(Duration.ofMinutes(30))
        reader.fieldsFor("lanes", listOf(request(100)))
        flagsOn = emptySet()
        clock = start.plus(Duration.ofMinutes(40))
        reader.fieldsFor("lanes", listOf(request(100)))
        flagsOn = setOf("lanes-line-fields")
        clock = start.plus(Duration.ofMinutes(80))

        val fields = reader.fieldsFor("lanes", listOf(request(100)))

        assertThat(fields).isEqualTo(SourceFields())
    }

    @ParameterizedTest
    @ValueSource(strings = ["Refs", "Closes", "Fixes", "Resolves"])
    fun `a pull request that names an open sub-issue after a closing keyword gives one item each`(keyword: String) {
        val rest = successfulRest(pullRequests = "[${pullRequestJson(200, "$keyword #101", "Build the line PR")}]")

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).hasSize(1)
        assertThat(fields.pullRequests).containsExactly(SourceItem("Build the line PR", "https://github.com/corekraft/kore/pull/200"))
    }

    @Test
    fun `a pull request that names a closed sub-issue gives no pull request item and no current work item`() {
        val rest =
            successfulRest(
                subIssues = mapOf(100 to "[${subIssueJson(101, "Closed sub-issue", state = "closed")}]"),
                pullRequests = "[${pullRequestJson(200, "Closes #101", "Closed work PR")}]",
            )

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).isEmpty()
        assertThat(fields.pullRequests).isEmpty()
    }

    @Test
    fun `a pull request that names another repository with a short prefix gives no pull request item and no current work item`() {
        val rest = successfulRest(pullRequests = "[${pullRequestJson(200, "Refs other/repo#101", "Other repo PR")}]")

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).isEmpty()
        assertThat(fields.pullRequests).isEmpty()
    }

    @Test
    fun `a pull request that names another repository by URL gives no pull request item and no current work item`() {
        val rest =
            successfulRest(
                pullRequests = "[${pullRequestJson(200, "Refs https://github.com/other/repo/issues/101", "Other repo PR")}]",
            )

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(fields.currentWork).isEmpty()
        assertThat(fields.pullRequests).isEmpty()
    }

    @Test
    fun `a read logs the number of calls it made in one line`() {
        val rest = successfulRest()

        reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(logged).containsExactly("line-fields-read calls=4")
    }

    @Test
    fun `a failed read logs the number of calls it made in one line`() {
        val rest = FakeLineRest { FakeLineRest.refused() }

        reader(rest).fieldsFor("lanes", listOf(request(100)))

        assertThat(logged).containsExactly("line-fields-refused github-unavailable: GitHub answered status 500. calls=1")
    }

    @Test
    fun `asks are the open issues of the product with ready-for-human or decision one-way-wait`() {
        val readyForHuman =
            "[" +
                issueJson(301, listOf("product-lanes", "ready-for-human"), "Ask lanes") + "," +
                issueJson(302, listOf("product-undercurrent", "ready-for-human"), "Ask undercurrent") + "," +
                issueJson(303, listOf("product-lanes", "ready-for-human"), "Pull request ask", extra = ""","pull_request":{"url":"https://github.com/corekraft/kore/pull/303"}""") +
                "]"
        val oneWayWait =
            "[" +
                issueJson(304, listOf("product-lanes", "decision:one-way-wait"), "Wait lanes") + "," +
                issueJson(301, listOf("product-lanes", "ready-for-human"), "Ask lanes") +
                "]"
        val rest =
            successfulRest(
                subIssues = mapOf(100 to "[]", 200 to "[]"),
                pullRequests = "[]",
                asksReadyForHuman = readyForHuman,
                asksOneWayWait = oneWayWait,
            )

        val fields = reader(rest).fieldsFor("lanes", listOf(request(100, "lanes"), request(200, "undercurrent")))

        assertThat(fields.asks).containsExactly(
            SourceItem("Ask lanes", "https://github.com/corekraft/kore/issues/301"),
            SourceItem("Wait lanes", "https://github.com/corekraft/kore/issues/304"),
        )
        assertThat(fields.currentWork).isEmpty()
        assertThat(fields.pullRequests).isEmpty()
        assertThat(fields.fieldsReadAt).isEqualTo(start)
    }

    @Test
    fun `gives no blocker list to a product whose blocked sub-issue is unread and reads lanes first`() {
        val lanesSubIssues = (101..115).joinToString(",") { subIssueJson(it, "Lane work $it", blockedBy = 1) }
        val rest =
            successfulRest(
                subIssues =
                    mapOf(
                        100 to "[$lanesSubIssues]",
                        200 to "[${subIssueJson(201, "Undercurrent work", blockedBy = 1)}]",
                    ),
                pullRequests = "[]",
                blockers =
                    (101..115).associateWith { number ->
                        "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]"
                    } + (201 to "[${blockerJson(8201, listOf("product-lanes"))}]"),
            )
        val reader = reader(rest)
        val requests = listOf(request(100, "lanes"), request(200, "undercurrent"))

        val undercurrent = reader.fieldsFor("undercurrent", requests)
        val lanes = reader.fieldsFor("lanes", requests)
        val subject = buildSubject("undercurrent", emptyList(), start, undercurrent) as SubjectBuild.Built

        assertThat(undercurrent.blockers).isNull()
        assertThat(subject.subject.toJson()).doesNotContain("\"blockers\"")
        assertThat(lanes.blockers).hasSize(15)
        val blockerPaths = rest.paths.filter { "/dependencies/blocked_by?" in it }
        assertThat(blockerPaths.first()).isEqualTo("issues/101/dependencies/blocked_by?per_page=100")
        assertThat(blockerPaths).doesNotContain("issues/201/dependencies/blocked_by?per_page=100")
    }
}
