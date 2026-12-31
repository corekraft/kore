package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.io.InputStream
import java.net.http.HttpClient
import java.net.http.HttpResponse
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@ExtendWith(OutputCaptureExtension::class)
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
            val healthy = readStreamInto(client, port, readToken, KEEPS_PRODUCT, lastEventId = null, count = ROUTE_EVENT_COUNT, heard = heard)
            awaitActiveSubscriptions(store, 1, limitMillis = WAIT_LIMIT_MILLIS)
            val stuck = connectRawStream(port, readToken, KEEPS_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

            try {
                awaitActiveSubscriptions(store, 2, limitMillis = WAIT_LIMIT_MILLIS)
                val appended = mutableListOf<Long>()
                var slowestAppendMillis = 0L
                (1..ROUTE_EVENT_COUNT).forEach { index ->
                    val begin = System.nanoTime()
                    appended += store.append(routeEvent(KEEPS_PRODUCT))!!.id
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
    fun `ends the stream of a reader that never reads within the write time limit`(output: CapturedOutput) {
        val stuck = connectRawStream(port, readToken, ENDS_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)

        try {
            awaitActiveSubscriptions(store, 1, limitMillis = WAIT_LIMIT_MILLIS)
            (1..SOCKET_FILLING_EVENT_COUNT).forEach { store.append(routeEvent(ENDS_PRODUCT)) }
            val lastAppendNanos = System.nanoTime()

            Thread.sleep(STILL_OPEN_MILLIS)
            assertThat(store.activeSubscriptions())
                .describedAs(
                    "The stream of the stuck reader ended within $STILL_OPEN_MILLIS ms after the appends. " +
                        "It must stay open until the write time limit of $WRITE_LIMIT_MILLIS ms passes.",
                )
                .isEqualTo(1)

            awaitStreamEnd(deadlineNanos = lastAppendNanos + TimeUnit.MILLISECONDS.toNanos(WRITE_LIMIT_MILLIS + SLACK_MILLIS))
            assertThat(output.all)
                .describedAs(
                    "The log says the lane is full, so the lane ended the stream and not the write time limit. " +
                        "Send fewer events than the lane holds.",
                )
                .doesNotContain(LANE_FULL_TEXT)
        } finally {
            stuck.close()
        }
    }

    @Test
    fun `refuses a stream while 64 readers never read, and admits one again once the write time limit has passed`() {
        withHttpClient { client ->
            val stuckReaders =
                (1..MAX_OPEN_STREAMS).map {
                    connectRawStream(port, readToken, REFUSES_LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)
                }

            try {
                awaitActiveSubscriptions(store, MAX_OPEN_STREAMS, limitMillis = WAIT_LIMIT_MILLIS)

                val refused = openStream(client, port, readToken, REFUSES_EMPTY_PRODUCT)
                assertThat(refused.statusCode()).isEqualTo(HTTP_UNAVAILABLE)
                val refusedBody = readLinesWithin(refused.body(), MAX_REFUSAL_BODY_LINES).joinToString("\n")
                assertThat(refusedBody).contains("\"code\":\"too-many-streams\"")

                (1..ROUTE_EVENT_COUNT).forEach { store.append(routeEvent(REFUSES_LANE_PRODUCT)) }
                awaitActiveSubscriptions(store, 0, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS)

                assertExactlyMaxCallersGetAPlace(client, port, readToken, REFUSES_EMPTY_PRODUCT)

                assertThat(
                    awaitAdmission(client, port, readToken, REFUSES_EMPTY_PRODUCT, limitMillis = WRITE_LIMIT_MILLIS + SLACK_MILLIS),
                ).isTrue()
            } finally {
                stuckReaders.forEach { it.close() }
            }
        }
    }

    private fun awaitStreamEnd(deadlineNanos: Long) {
        while (store.activeSubscriptions() != 0 && System.nanoTime() < deadlineNanos) Thread.sleep(POLL_MILLIS)
        assertThat(store.activeSubscriptions())
            .describedAs(
                "The stream of the stuck reader did not end within the write time limit of $WRITE_LIMIT_MILLIS ms " +
                    "plus the slack of $SLACK_MILLIS ms. Check that the write time limit ends a stream whose reader never reads.",
            )
            .isZero()
    }

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(WAIT_LIMIT_MILLIS)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(POLL_MILLIS)
    }

    private fun assertExactlyMaxCallersGetAPlace(client: HttpClient, port: Int, token: String, product: String) {
        val admitted = mutableListOf<HttpResponse<InputStream>>()
        try {
            (1..MAX_OPEN_STREAMS).forEach { caller ->
                val response = openStream(client, port, token, product)
                admitted += response
                assertThat(response.statusCode())
                    .describedAs(
                        "Caller $caller of $MAX_OPEN_STREAMS did not get a place. " +
                            "Each of the first $MAX_OPEN_STREAMS callers must get $HTTP_OK.",
                    )
                    .isEqualTo(HTTP_OK)
            }

            val overLimit = openStream(client, port, token, product)
            try {
                assertThat(overLimit.statusCode())
                    .describedAs(
                        "The caller after $MAX_OPEN_STREAMS callers got a place. " +
                            "It must get $HTTP_UNAVAILABLE while the lane holds $MAX_OPEN_STREAMS streams.",
                    )
                    .isEqualTo(HTTP_UNAVAILABLE)
            } finally {
                overLimit.body().close()
            }
        } finally {
            admitted.forEach { it.body().close() }
        }
    }

    private companion object {
        const val KEEPS_PRODUCT = "keeps-every-event-for-another-caller"
        const val ENDS_PRODUCT = "ends-the-stream-within-the-limit"
        const val REFUSES_LANE_PRODUCT = "refuses-while-64-readers-never-read"
        const val REFUSES_EMPTY_PRODUCT = "refuses-while-64-readers-empty"
        const val LANE_FULL_TEXT = "its lane is full"
        const val SOCKET_FILLING_EVENT_COUNT = 900
        const val STILL_OPEN_MILLIS = 1_000L
        const val MAX_OPEN_STREAMS = 64
        const val PACE_EVERY = 100
        const val WRITE_LIMIT_MILLIS = 2_000L
        const val APPEND_LIMIT_MILLIS = 1_000L
        const val HTTP_OK = 200
        const val HTTP_UNAVAILABLE = 503
    }
}
