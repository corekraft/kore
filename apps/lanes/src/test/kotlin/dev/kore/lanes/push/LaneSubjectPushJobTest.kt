package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.FakeLineRest
import dev.kore.lanes.line.LineFieldsReader
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LaneSubjectPushJobTest {
    private var clock: Instant = Instant.parse("2026-12-30T10:00:00Z")
    private val flagOn: FlagSource = { name -> name == "lanes-undercurrent-push" }
    private val flagOff: FlagSource = { false }
    private val validLink = "https://github.com/corekraft/kore/issues/8291"
    private val port = FakeLaneSubjectPort()
    private val lines = mutableListOf<String>()

    private fun request(
        key: String,
        station: Station = Station.LIVE,
        title: String = "Request $key",
        product: String = "undercurrent",
        link: String = validLink,
    ) = SourceRequest(
        product = product,
        key = key,
        title = title,
        link = link,
        station = station,
        enteredAt = null,
    )

    private fun done(vararg requests: SourceRequest) = RequestRead.Done(requests.toList(), clock)

    private fun jobOf(
        source: RequestSource,
        sink: LaneSubjectPort = port,
        flags: FlagSource = flagOn,
        fieldsFor: (String, List<SourceRequest>) -> SourceFields = { _, _ -> SourceFields() },
        build: (String, List<SourceRequest>, Instant, SourceFields) -> SubjectBuild = { product, requests, moment, fields ->
            buildSubject(product, requests, moment, fields)
        },
    ) = LaneSubjectPushJob(
        flags = flags,
        requests = source,
        port = sink,
        now = { clock },
        log = { line -> lines += line },
        fieldsFor = fieldsFor,
        build = build,
    )

    private fun reader(rest: FakeLineRest, fieldsEnabled: Boolean = true) =
        LineFieldsReader(
            rest = rest,
            flags = { true },
            now = { clock },
            repository = "corekraft/kore",
            fieldsEnabled = fieldsEnabled,
        )

    @Test
    fun `pushes a subject that holds the fields from the line fields reader`() {
        val rest =
            FakeLineRest { path ->
                when {
                    path == "issues/100/sub_issues?per_page=100&page=1" ->
                        FakeLineRest.done(
                            """[{"number":101,"title":"Build the line","html_url":"https://github.com/corekraft/kore/issues/101","state":"open","labels":[],"issue_dependencies_summary":{"blocked_by":0,"total_blocked_by":0}}]""",
                        )
                    path == "pulls?state=open&per_page=100&page=1" ->
                        FakeLineRest.done(
                            """[{"number":200,"title":"Build the line PR","html_url":"https://github.com/corekraft/kore/pull/200","body":"Refs #101"}]""",
                        )
                    path.contains("labels=") -> FakeLineRest.done("[]")
                    else -> FakeLineRest.refused("unexpected-call", "Unexpected GET $path")
                }
            }
        val lineFields = reader(rest)
        val source = ScriptedRequestSource(done(request("1", link = "https://github.com/corekraft/kore/issues/100")))

        jobOf(source, fieldsFor = lineFields::fieldsFor).run()

        val subject = port.pushes.single()
        assertThat(subject.fieldsReadAt).isEqualTo("2026-12-30T10:00:00Z")
        assertThat(subject.currentWork)
            .isEqualTo(
                LaneList(total = 1, items = listOf(LaneItem("Build the line", "https://github.com/corekraft/kore/issues/101"))),
            )
        assertThat(subject.pullRequests)
            .isEqualTo(
                LaneList(total = 1, items = listOf(LaneItem("Build the line PR", "https://github.com/corekraft/kore/pull/200"))),
            )
        assertThat(subject.asks).isEqualTo(LaneList(total = 0, items = emptyList<LaneItem>()))
        assertThat(subject.blockers).isEqualTo(LaneList(total = 0, items = emptyList<LaneBlocker>()))
    }

    @Test
    fun `pushes a subject with no fields when the line fields reader gives none`() {
        val rest = FakeLineRest { FakeLineRest.refused("unexpected-call", "Unexpected GET") }
        val lineFields = reader(rest, fieldsEnabled = false)
        val source = ScriptedRequestSource(done(request("1", link = "https://github.com/corekraft/kore/issues/100")))

        jobOf(source, fieldsFor = lineFields::fieldsFor).run()

        val subject = port.pushes.single()
        assertThat(subject.fieldsReadAt).isNull()
        assertThat(subject.currentWork).isNull()
        assertThat(subject.blockers).isNull()
        assertThat(subject.asks).isNull()
        assertThat(subject.pullRequests).isNull()
        assertThat(subject.toJson()).doesNotContain("fieldsReadAt", "currentWork", "blockers", "asks", "pullRequests")
        assertThat(rest.paths).isEmpty()
    }

    @Test
    fun `pushes one subject for a product with requests when the flag is on`() {
        val source = ScriptedRequestSource(done(request("1")))

        jobOf(source).run()

        assertThat(port.pushes).hasSize(1)
        assertThat(port.pushes.single().product).isEqualTo("undercurrent")
        assertThat(port.pushes.single().requests.map { it.key }).containsExactly("1")
    }

    @Test
    fun `gives no push on a second run with no change before 60 minutes have passed`() {
        val job = jobOf(ScriptedRequestSource(done(request("1"))))

        job.run()
        clock = clock.plusSeconds(59 * 60)
        job.run()

        assertThat(port.pushes).hasSize(1)
    }

    @Test
    fun `pushes once more when 60 minutes have passed with no change`() {
        val job = jobOf(ScriptedRequestSource(done(request("1"))))

        job.run()
        clock = clock.plusSeconds(60 * 60)
        job.run()

        assertThat(port.pushes).hasSize(2)
    }

    @Test
    fun `pushes again before 60 minutes when the body changes`() {
        val source = ScriptedRequestSource(done(request("1", title = "Show the run age")))
        val job = jobOf(source)

        job.run()
        clock = clock.plusSeconds(5 * 60)
        source.answer = done(request("1", title = "Show the run cost"))
        job.run()

        assertThat(port.pushes).hasSize(2)
        assertThat(port.pushes.last().requests.single().title).isEqualTo("Show the run cost")
    }

    @Test
    fun `reads nothing and pushes nothing while the flag is off`() {
        val source = ScriptedRequestSource(done(request("1")))

        jobOf(source, flags = flagOff).run()

        assertThat(source.reads).isEqualTo(0)
        assertThat(port.pushes).isEmpty()
    }

    @Test
    fun `pushes nothing for a refused read, and pushes the subject on the next run that reads`() {
        val source = ScriptedRequestSource(RequestRead.Refused("github-unavailable", "GitHub did not answer the read."))
        val job = jobOf(source)

        job.run()

        assertThat(port.pushes).isEmpty()
        assertThat(lines).containsExactly("read-refused github-unavailable: GitHub did not answer the read.")

        source.answer = done(request("1"))
        job.run()

        assertThat(port.pushes).hasSize(1)
    }

    @Test
    fun `tries a failed push again on the next run`() {
        val refusingFirst = PortRefusingFirstPush()
        val job = jobOf(ScriptedRequestSource(done(request("1"))), sink = refusingFirst)

        job.run()
        job.run()

        assertThat(refusingFirst.attempts).hasSize(2)
        assertThat(refusingFirst.attempts.map { it.requests.size }).containsExactly(1, 1)
    }

    @Test
    fun `pushes one subject of five zero counts for a product that had requests and now has none`() {
        val source = ScriptedRequestSource(done(request("1")))
        val job = jobOf(source)

        job.run()
        clock = clock.plusSeconds(5 * 60)
        source.answer = done()
        job.run()

        assertThat(port.pushes).hasSize(2)
        assertThat(port.pushes.last().stations).isEqualTo(LaneStations(received = 0, grilling = 0, specced = 0, delivering = 0, live = 0))
        assertThat(port.pushes.last().requests).isEmpty()
    }

    @Test
    fun `keeps a product that now has none on the 60-minute push after its one zero push`() {
        val source = ScriptedRequestSource(done(request("1")))
        val job = jobOf(source)

        job.run()
        clock = clock.plusSeconds(5 * 60)
        source.answer = done()
        job.run()
        clock = clock.plusSeconds(55 * 60)
        job.run()
        clock = clock.plusSeconds(5 * 60)
        job.run()

        assertThat(port.pushes).hasSize(3)
        assertThat(port.pushes.map { it.requests.size }).containsExactly(1, 0, 0)
    }

    @Test
    fun `pushes each product in its own subject`() {
        val job = jobOf(ScriptedRequestSource(done(request("1"), request("2", product = "lanes"))))

        job.run()

        assertThat(port.pushes.map { it.product }).containsExactlyInAnyOrder("undercurrent", "lanes")
    }

    @Test
    fun `gives no push for a product whose subject is refused, and logs subject-refused for it`() {
        val refusingBroken: (String, List<SourceRequest>, Instant, SourceFields) -> SubjectBuild = {
            product,
            requests,
            moment,
            fields,
            ->
            if (product == "broken") {
                SubjectBuild.Refused("subject-refused", "Fake refusal for the broken product.")
            } else {
                buildSubject(product, requests, moment, fields)
            }
        }
        val job = jobOf(ScriptedRequestSource(done(request("1", product = "broken"), request("2"))), build = refusingBroken)

        job.run()

        assertThat(port.pushes.map { it.product }).containsExactly("undercurrent")
        assertThat(lines).containsExactly("subject-refused broken: Fake refusal for the broken product.")
    }

    @Test
    fun `logs each notice that the subject builder gives, naming the request`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val job = jobOf(ScriptedRequestSource(done(request("7", title = "Fix $token"))))

        job.run()

        assertThat(lines)
            .containsExactly(
                "The title of the request at $validLink (key `7`) is not shown. The subject holds `#7: title not shown` in its place. " +
                    "Remove the secret-like text from the title, or give a title of 1 to $MAX_TITLE_CHARACTERS characters without it, then push again.",
            )
    }

    @Test
    fun `never pushes a token that sits in a request title or a request link`() {
        val titleToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val linkToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0456").joinToString("_")
        val job =
            jobOf(
                ScriptedRequestSource(
                    done(
                        request("7", title = "Fix $titleToken"),
                        request("8", link = "https://github.com/corekraft/$linkToken/issues/8"),
                    ),
                ),
            )

        job.run()

        assertThat(port.pushes.map { it.toJson() }).hasSize(1)
        assertThat(port.pushes.single().toJson())
            .doesNotContain(titleToken)
            .doesNotContain(linkToken)
    }

    @Test
    fun `never logs a token that sits in a request title or a request link`() {
        val titleToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val linkToken = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0456").joinToString("_")
        val job =
            jobOf(
                ScriptedRequestSource(
                    done(
                        request("7", title = "Fix $titleToken"),
                        request("8", link = "https://github.com/corekraft/$linkToken/issues/8"),
                    ),
                ),
            )

        job.run()

        assertThat(lines).hasSize(2)
        assertThat(lines.joinToString("\n"))
            .doesNotContain(titleToken)
            .doesNotContain(linkToken)
    }

    @Test
    fun `keeps a failed push in the log with the product and the reason`() {
        val job = jobOf(ScriptedRequestSource(done(request("1"))), sink = PortRefusingFirstPush())

        job.run()

        assertThat(lines).containsExactly("push-failed undercurrent: Undercurrent did not answer the push.")
    }
}

private class ScriptedRequestSource(var answer: RequestRead) : RequestSource {
    var reads = 0
        private set

    override fun read(): RequestRead {
        reads += 1
        return answer
    }
}

private class PortRefusingFirstPush : LaneSubjectPort {
    val attempts = mutableListOf<LaneSubject>()

    override fun push(subject: LaneSubject): PushResult {
        attempts += subject
        return if (attempts.size == 1) {
            PushResult.Failed("Undercurrent did not answer the push.")
        } else {
            PushResult.Accepted
        }
    }
}
