package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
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
@SpringBootTest(webEnvironment = RANDOM_PORT, properties = ["lanes.event-stream-write-timeout=60s"])
@Import(FakeAuthorizerSeam::class, DisconnectFlagOnSeam::class, CountingEventStoreSeam::class)
class EventStreamLongWriteLimitRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: CountingEventStore

    private val readToken = listOf("long", "limit", "read").joinToString("-")

    @BeforeEach
    fun grantTheToken() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `admits no caller within the slack while the write time limit is 60 seconds and 64 readers never read`(output: CapturedOutput) {
        withHttpClient { client ->
            val stuckReaders =
                (1..MAX_OPEN_STREAMS).map {
                    connectRawStream(port, readToken, LANE_PRODUCT, lastEventId = null, receiveBufferBytes = SMALL_RECEIVE_BUFFER_BYTES)
                }

            try {
                awaitActiveSubscriptions(store, MAX_OPEN_STREAMS, limitMillis = WAIT_LIMIT_MILLIS)

                val refused = openStream(client, port, readToken, EMPTY_PRODUCT)
                assertThat(refused.statusCode()).isEqualTo(503)
                readLinesWithin(refused.body(), MAX_REFUSAL_BODY_LINES)

                (1..BELOW_LANE_CAPACITY_EVENT_COUNT).forEach { store.append(routeEvent(LANE_PRODUCT)) }

                assertThat(awaitAdmission(client, port, readToken, EMPTY_PRODUCT, limitMillis = SLACK_MILLIS)).isFalse()
                assertThat(output.all)
                    .describedAs(
                        "The log says the lane is full, so the lane ended the stream and not the write time limit. " +
                            "Send fewer events than the lane holds.",
                    )
                    .doesNotContain(LANE_FULL_TEXT)
            } finally {
                stuckReaders.forEach { it.close() }
            }
        }
    }

    private companion object {
        const val LANE_PRODUCT = "admits-no-caller-within-slack-lane"
        const val EMPTY_PRODUCT = "admits-no-caller-within-slack-empty"
        const val MAX_OPEN_STREAMS = 64
        const val BELOW_LANE_CAPACITY_EVENT_COUNT = 900
        const val LANE_FULL_TEXT = "its lane is full"
    }
}
