package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimFilter
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.TestPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, QueueMidCallFlagSeam::class, QueueMidCallDatabaseSeam::class)
@TestPropertySource(properties = ["lanes.envoy-of.alpha=alpha-envoy/lead"])
class QueuesRouteMidCallFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var flags: QueueMidCallFlagSeam

    @Autowired
    private lateinit var weights: WeightStore

    private val token = listOf("queues", "mid", "call").joinToString("-")

    @BeforeEach
    fun setUp() {
        authorizer.clear()
        authorizer.grant(token, "alpha-envoy/lead", setOf("order-queue", "read", "make-claim"))
        weights.append(WeightEntry("alpha", 1, "test"))
    }

    @Test
    fun `answers 503 with the code not-enabled when lanes-weights goes off during a queue order, a queue read and a next claim`() {
        flags.arm()
        val put = call("PUT", "/queues/alpha", """{"leaves":[11,12],"reason":"mid-call","version":0}""", "mid-call-order")
        flags.arm()
        val get = call("GET", "/queues/alpha", null, null)
        flags.arm()
        val next = call("POST", "/next-claim", """{"product":"alpha","sandbox":"sbx-1"}""", "mid-call-next")

        assertThat(put.statusCode()).isEqualTo(503)
        assertThat(put.body()).contains("\"code\":\"not-enabled\"")
        assertThat(get.statusCode()).isEqualTo(503)
        assertThat(get.body()).contains("\"code\":\"not-enabled\"")
        assertThat(next.statusCode()).isEqualTo(503)
        assertThat(next.body()).contains("\"code\":\"not-enabled\"")
    }

    private fun call(method: String, path: String, body: String?, key: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
        if (key != null) builder.header("Idempotency-Key", key)
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}

@TestConfiguration(proxyBeanMethods = false)
class QueueMidCallFlagSeam {
    private var weightsChecks = 0

    fun arm() {
        weightsChecks = 0
    }

    @Bean
    @Primary
    fun queueMidCallFlags(): FlagSource = { flagName ->
        when (flagName) {
            "lanes-weights" -> weightsChecks++ == 0
            "lanes-claims" -> true
            else -> false
        }
    }
}

@TestConfiguration(proxyBeanMethods = false)
class QueueMidCallDatabaseSeam {
    @Bean
    @Primary
    fun queueMidCallClaimStore(): ClaimStore =
        mock(ClaimStore::class.java).also { store ->
            given(store.list(ClaimFilter(open = true))).willReturn(emptyList())
        }

    @Bean
    @Primary
    fun queueMidCallJdbc(): JdbcTemplate = mock(JdbcTemplate::class.java)
}
