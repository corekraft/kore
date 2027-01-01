package dev.kore.lanes.weights

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class SlotsClaimsOffSeam {
    @Bean
    @Primary
    fun slotsClaimsOffFlags(): FlagSource = { flagName -> flagName == "lanes-weights" }
}

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, SlotsClaimsOffSeam::class)
class SlotsRouteClaimsOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Test
    fun `answers 503 with the code not-enabled and a next step that names lanes-claims while lanes-claims is off`() {
        val token = listOf("slots", "claims", "off").joinToString("-")
        authorizer.clear()
        authorizer.grant(token, "caller", setOf("read"))
        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/slots"))
                .header("Authorization", "Bearer $token")
                .GET()
                .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
        assertThat(response.body()).contains("lanes-claims")
        assertThat(response.body()).contains("proof")
    }
}
