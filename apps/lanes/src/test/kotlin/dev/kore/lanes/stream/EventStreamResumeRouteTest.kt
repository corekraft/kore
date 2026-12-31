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
@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, DisconnectFlagOnSeam::class, CountingEventStoreSeam::class)
class EventStreamResumeRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: CountingEventStore

    private val readToken = listOf("resume", "reader", "read").joinToString("-")

    @BeforeEach
    fun grantTheToken() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `resumes a caller whose lane filled with its last id, and it gets each missing event once, in order`() {
        val appended = mutableListOf<Long>()
        (1..RECEIVED_BEFORE_STALL).forEach { appended += store.append(routeEvent(RESUME_PRODUCT))!!.id }
        val received = mutableListOf<Long>()
        val stalled = connectRawStream(port, readToken, RESUME_PRODUCT, lastEventId = null, receiveBufferBytes = null)

        try {
            readIdsInto(stalled.getInputStream().bufferedReader(), RECEIVED_BEFORE_STALL, received)
            (1..ROUTE_EVENT_COUNT).forEach { appended += store.append(routeEvent(RESUME_PRODUCT))!!.id }
        } finally {
            stalled.close()
        }

        val resumed = CopyOnWriteArrayList<Long>()
        withHttpClient { client ->
            readStreamInto(
                client,
                port,
                readToken,
                RESUME_PRODUCT,
                lastEventId = received.last().toString(),
                count = ROUTE_EVENT_COUNT,
                heard = resumed,
            ).get(WAIT_LIMIT_SECONDS, TimeUnit.SECONDS)
        }

        assertThat(received).hasSize(RECEIVED_BEFORE_STALL)
        assertThat(received + resumed).containsExactlyElementsOf(appended)
    }

    private companion object {
        const val RESUME_PRODUCT = "resume-lane"
        const val RECEIVED_BEFORE_STALL = 5
        const val WAIT_LIMIT_SECONDS = 30L
    }
}
