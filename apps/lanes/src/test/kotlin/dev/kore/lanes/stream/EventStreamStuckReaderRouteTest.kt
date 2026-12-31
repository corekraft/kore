package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@Timeout(value = ROUTE_TEST_LIMIT_SECONDS, unit = TimeUnit.SECONDS, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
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
        awaitActiveSubscriptions(store, 0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)
    }

    @Test
    fun `keeps every event for another caller, and appends fast, while a reader never reads`() {
        val heard = CopyOnWriteArrayList<Long>()
        withHttpClient { client ->
            val healthy = readStreamInto(client, port, readToken, LANE_PRODUCT, lastEventId = newestIdOnLane(), count = ROUTE_EVENT_COUNT, heard = heard)
            awaitActiveSubscriptions(store, 1, limitMillis = WAIT_LIMIT_MILLIS)
            val stuck = connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

            try {
                awaitActiveSubscriptions(store, 2, limitMillis = WAIT_LIMIT_MILLIS)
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
    }

    @Test
    fun `ends the stream of a reader that never reads within the write time limit`() {
        val stuck = connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

        try {
            awaitActiveSubscriptions(store, 1, limitMillis = WAIT_LIMIT_MILLIS)
            (1..ROUTE_EVENT_COUNT).forEach { store.append(routeEvent(LANE_PRODUCT)) }

            awaitActiveSubscriptions(store, 0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)
        } finally {
            stuck.close()
        }
    }

    @Test
    fun `refuses a stream while 64 readers never read, and admits one again once the write time limit has passed`() {
        withHttpClient { client ->
            val stuckReaders =
                (1..MAX_OPEN_STREAMS).map {
                    connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)
                }

            try {
                awaitActiveSubscriptions(store, MAX_OPEN_STREAMS, limitMillis = WAIT_LIMIT_MILLIS)

                val refused = openStream(client, port, readToken, EMPTY_PRODUCT)
                assertThat(refused.statusCode()).isEqualTo(503)
                val refusedBody = readLinesWithin(refused.body(), MAX_REFUSAL_BODY_LINES).joinToString("\n")
                assertThat(refusedBody).contains("\"code\":\"too-many-streams\"")

                (1..ROUTE_EVENT_COUNT).forEach { store.append(routeEvent(LANE_PRODUCT)) }
                awaitActiveSubscriptions(store, 0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)

                assertThat(
                    awaitAdmission(client, port, readToken, EMPTY_PRODUCT, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS),
                ).isTrue()
            } finally {
                stuckReaders.forEach { it.close() }
            }
        }
    }

    private fun newestIdOnLane(): String? = store.after(LANE_PRODUCT, afterId = 0L).lastOrNull()?.id?.toString()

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
        const val APPEND_LIMIT_MILLIS = 1_000L
    }
}
