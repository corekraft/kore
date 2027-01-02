package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, AcceptFlagOnSeam::class)
class AcceptSliceRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val acceptToken = listOf("accept", "work").joinToString("-")
    private val readToken = listOf("accept", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(acceptToken, "owner/lead", setOf("accept-work"))
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `reaches the accept route through the filter chain, which answers 503 while no Lanes database is set`() {
        val response = send("POST", "/wayfinder/slices", "Bearer $acceptToken", SLICE_BODY)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    @Test
    fun `reaches the copy route through the filter chain, which answers 503 while no Lanes database is set`() {
        val response = send("GET", "/wayfinder/slices/10074", "Bearer $readToken", null)

        assertThat(response.statusCode()).isEqualTo(503)
    }

    @Test
    fun `answers 401 on the accept route when the call has no token`() {
        val response = send("POST", "/wayfinder/slices", null, SLICE_BODY)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    private fun send(method: String, path: String, authorization: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
        if (authorization != null) builder.header("Authorization", authorization)
        if (body == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody())
        } else {
            builder.header("Idempotency-Key", "accept-10074-1").method(method, HttpRequest.BodyPublishers.ofString(body))
        }
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private companion object {
        const val SLICE_BODY =
            """{"issue":10074,"goal":"goal-wayfinder","title":"Accept a slice","text":"Give back the text.","files":["a.kt"],"blockers":[],"version":0}"""
    }
}

@TestConfiguration(proxyBeanMethods = false)
class AcceptFlagOnSeam {
    @Bean
    @Primary
    fun acceptFlagOn(): FlagSource = { flagName -> flagName == "lanes-wayfinder" }
}
