package dev.kore.lanes.push

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import java.time.Instant
import java.time.temporal.ChronoUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory

class LaneSubjectPushJobTest {
    @Test
    fun withFlagOn_productWithRequests_givesOnePush() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()

        assertThat(port.pushes).hasSize(1)
        assertThat(port.pushes[0].product).isEqualTo("lanes")
        assertThat(port.pushes[0].requests).hasSize(1)
    }

    @Test
    fun secondRunWithNoChange_beforeOneHour_noPush() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()
        assertThat(port.pushes).hasSize(1)

        now = now.plusSeconds(30)
        job.push()

        assertThat(port.pushes).hasSize(1)
    }

    @Test
    fun secondRunWithNoChange_afterOneHour_pushes() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()
        assertThat(port.pushes).hasSize(1)

        now = now.plus(60, ChronoUnit.MINUTES)
        job.push()

        assertThat(port.pushes).hasSize(2)
    }

    @Test
    fun refusedRead_noPush() {
        val port = FakeLaneSubjectPort()
        val requestSource =
            object : RequestSource {
                override fun read(): RequestRead = RequestRead.Refused("rate-limited", "Rate limited by GitHub")
            }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        job.push()

        assertThat(port.pushes).isEmpty()
    }

    @Test
    fun withFlagOff_jobReadsNothingAndPushesNothing() {
        var readCount = 0
        val requestSource =
            object : RequestSource {
                override fun read(): RequestRead {
                    readCount++
                    return RequestRead.Done(emptyList(), now)
                }
            }
        val port = FakeLaneSubjectPort()
        val flags = flagsWith("lanes-undercurrent-push" to false)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        job.push()

        assertThat(readCount).isEqualTo(0)
        assertThat(port.pushes).isEmpty()
    }

    @Test
    fun productWithNoRequestsNowButHadRequestsBefore_pushesOnceWithZeroCounts() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)
        job.push()
        assertThat(port.pushes).hasSize(1)

        requestSource.hold(emptyList())
        job.push()

        assertThat(port.pushes).hasSize(2)
        assertThat(port.pushes[1].requests).isEmpty()
        assertThat(port.pushes[1].stations).isEqualTo(LaneStations(0, 0, 0, 0, 0))
    }

    @Test
    fun refusedTitle_logsNoticeNamingTheRequest() {
        val logger = LoggerFactory.getLogger("dev.kore.lanes.push") as Logger
        val listAppender = ListAppender<ILoggingEvent>()
        listAppender.start()
        logger.addAppender(listAppender)

        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()

        assertThat(port.pushes).hasSize(1)
        assertThat(port.pushes[0].requests[0].title).isEqualTo("#1")
        assertThat(listAppender.list).anySatisfy { event ->
            assertThat(event.message).contains("refused title").contains("issues/1")
        }

        logger.detachAppender(listAppender)
    }

    @Test
    fun refusedTitle_includesRequestWithNumberInPlace() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()

        assertThat(port.pushes).hasSize(1)
        assertThat(port.pushes[0].requests).hasSize(1)
        assertThat(port.pushes[0].requests[0].title).isEqualTo("#1")
    }

    @Test
    fun refusedKeyOrLink_refusesThatRequestOnly() {
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
                SourceRequest(
                    product = "lanes",
                    key = "",
                    title = "Second request with bad key",
                    link = "https://github.com/corekraft/kore/issues/2",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)

        job.push()

        assertThat(port.pushes).hasSize(1)
        assertThat(port.pushes[0].requests).hasSize(1)
        assertThat(port.pushes[0].requests[0].key).isEqualTo("req1")
    }

    @Test
    fun zeroCountPushRetryAfterFailedPush() {
        val port = object : LaneSubjectPort {
            var failCount = 0
            override fun push(subject: LaneSubject): PushResult {
                if (failCount > 0 && subject.requests.isEmpty()) {
                    failCount--
                    return PushResult.Failed("temporary failure")
                }
                return PushResult.Accepted
            }
        }
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to true)
        val job = LaneSubjectPushJob(requestSource, port, flags)

        val requests =
            listOf(
                SourceRequest(
                    product = "lanes",
                    key = "req1",
                    title = "First request",
                    link = "https://github.com/corekraft/kore/issues/1",
                    station = Station.RECEIVED,
                    enteredAt = now,
                ),
            )
        requestSource.hold(requests)
        job.push()

        requestSource.hold(emptyList())
        port.failCount = 1
        job.push()

        now = now.plus(5, ChronoUnit.MINUTES)
        job.push()

        assertThat(port.failCount).isEqualTo(0)
    }

    private fun flagsWith(vararg pairs: Pair<String, Boolean>): FlagSource {
        val map = mapOf(*pairs)
        return { name -> map[name] ?: false }
    }

    companion object {
        private var now = Instant.parse("2026-12-27T10:00:00Z")
    }
}
