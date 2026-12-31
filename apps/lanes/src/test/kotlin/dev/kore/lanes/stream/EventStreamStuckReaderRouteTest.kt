package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT, properties = ["lanes.event-stream-write-timeout=2s"])
@Import(FakeAuthorizerSeam::class, DisconnectFlagOnSeam::class, CountingEventStoreSeam::class)
class EventStreamStuckReaderRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: CountingEventStore

    private val readToken = listOf("stuck", "reader", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokenAndWaitForTheLastStreamToEnd() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        awaitSubscriptions(0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)
    }

    @Test
    fun `keeps every event for another caller, and appends fast, while a reader never reads`() {
        val heard = CopyOnWriteArrayList<Long>()
        val healthy = readStreamInto(port, readToken, LANE_PRODUCT, lastEventId = newestIdOnLane(), count = ROUTE_EVENT_COUNT, heard = heard)
        awaitSubscriptions(1, limitMillis = WAIT_LIMIT_MILLIS)
        val stuck = connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

        try {
            awaitSubscriptions(2, limitMillis = WAIT_LIMIT_MILLIS)
            val appended = mutableListOf<Long>()
            var slowestAppendMillis = 0L
            (1..ROUTE_EVENT_COUNT).forEach { index ->
                val begin = System.nanoTime()
                appended += store.append(routeEvent(LANE_PRODUCT))!!.id
                slowestAppendMillis = maxOf(slowestAppendMillis, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - begin))
                if (index % PACE_EVERY == 0) waitUntil { heard.size >= index }
            }

            assertThat(slowestAppendMillis).isLessThan(APPEND_LIMIT_MILLIS)
            healthy.get(WAIT_LIMIT_MILLIS, TimeUnit.MILLISECONDS)
            assertThat(heard).containsExactlyElementsOf(appended)
        } finally {
            stuck.close()
        }
    }

    @Test
    fun `ends the stream of a reader that never reads within the write time limit`() {
        val stuck = connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

        try {
            awaitSubscriptions(1, limitMillis = WAIT_LIMIT_MILLIS)
            (1..ROUTE_EVENT_COUNT).forEach { store.append(routeEvent(LANE_PRODUCT)) }

            awaitSubscriptions(0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)
        } finally {
            stuck.close()
        }
    }

    @Test
    fun `refuses a stream while 64 readers never read, and admits one again once the write time limit has passed`() {
        val stuckReaders =
            (1..MAX_OPEN_STREAMS).map {
                connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)
            }

        try {
            awaitSubscriptions(MAX_OPEN_STREAMS, limitMillis = WAIT_LIMIT_MILLIS)
            (1..ROUTE_EVENT_COUNT).forEach { store.append(routeEvent(LANE_PRODUCT)) }

            val refused = openStream(port, readToken, EMPTY_PRODUCT)
            val refusedBody = refused.body().bufferedReader().use { it.readText() }
            assertThat(refused.statusCode()).isEqualTo(503)
            assertThat(refusedBody).contains("\"code\":\"too-many-streams\"")

            assertThat(awaitAdmission(limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)).isTrue()
        } finally {
            stuckReaders.forEach { it.close() }
        }
    }

    private fun awaitAdmission(limitMillis: Long): Boolean {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limitMillis)
        while (System.nanoTime() < deadline) {
            val response = openStream(port, readToken, EMPTY_PRODUCT)
            val admitted = response.statusCode() == 200
            response.body().close()
            if (admitted) return true
            Thread.sleep(POLL_MILLIS)
        }
        return false
    }

    private fun newestIdOnLane(): String? = store.after(LANE_PRODUCT, afterId = 0L).lastOrNull()?.id?.toString()

    private fun awaitSubscriptions(expected: Int, limitMillis: Long) {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limitMillis)
        while (System.nanoTime() < deadline && store.activeSubscriptions() != expected) {
            Thread.sleep(POLL_MILLIS)
        }
        assertThat(store.activeSubscriptions()).isEqualTo(expected)
    }

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(WAIT_LIMIT_MILLIS)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(POLL_MILLIS)
    }

    private companion object {
        const val LANE_PRODUCT = "stuck-lane"
        const val EMPTY_PRODUCT = "stuck-empty"
        const val MAX_OPEN_STREAMS = 64
        const val PACE_EVERY = 100
        const val WRITE_LIMIT_MILLIS = 2_000L
        const val SLACK_MILLIS = 5_000L
        const val WAIT_LIMIT_MILLIS = 10_000L
        const val APPEND_LIMIT_MILLIS = 1_000L
        const val POLL_MILLIS = 20L
    }
}
