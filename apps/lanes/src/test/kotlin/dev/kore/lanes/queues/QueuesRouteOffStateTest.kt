package dev.kore.lanes.queues

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.clearInvocations
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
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
@Import(FakeAuthorizerSeam::class, QueueOffStateFlagSeam::class, QueueOffStateDatabaseSeam::class)
@TestPropertySource(properties = ["lanes.envoy-of.alpha=alpha-envoy/lead"])
class QueuesRouteOffStateTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Test
    fun `answers 404 in the off state to PUT and GET queues and POST next-claim with a database set, and runs no SQL`() {
        val token = listOf("queues", "off", "state").joinToString("-")
        authorizer.grant(token, "alpha-envoy/lead", setOf("order-queue", "read", "make-claim"))
        clearInvocations(jdbc)

        val put = call("PUT", "/queues/alpha", token, """{"leaves":[11,12],"reason":"off","version":0}""", "off-state-order")
        val get = call("GET", "/queues/alpha", token, null, null)
        val next = call("POST", "/next-claim", token, """{"product":"alpha","sandbox":"sbx-1"}""", "off-state-next")

        assertThat(put.statusCode()).isEqualTo(404)
        assertThat(get.statusCode()).isEqualTo(404)
        assertThat(next.statusCode()).isEqualTo(404)
        verifyNoInteractions(jdbc)
    }

    private fun call(method: String, path: String, token: String, body: String?, key: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
        if (key != null) builder.header("Idempotency-Key", key)
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}

@TestConfiguration(proxyBeanMethods = false)
class QueueOffStateFlagSeam {
    @Bean
    @Primary
    fun queueOffStateFlags(): FlagSource = { false }
}

@TestConfiguration(proxyBeanMethods = false)
class QueueOffStateDatabaseSeam {
    @Bean
    @Primary
    fun queueOffStateJdbc(): JdbcTemplate = mock(JdbcTemplate::class.java)
}
