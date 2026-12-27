package dev.kore.lanes.push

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
        val port = FakeLaneSubjectPort()
        val requestSource = FakeRequestSource { now }
        val flags = flagsWith("lanes-undercurrent-push" to false)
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

        assertThat(port.pushes).isEmpty()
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

    private fun flagsWith(vararg pairs: Pair<String, Boolean>): FlagSource {
        val map = mapOf(*pairs)
        return { name -> map[name] ?: false }
    }

    companion object {
        private var now = Instant.parse("2026-12-27T10:00:00Z")
    }
}
