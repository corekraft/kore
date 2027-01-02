package dev.kore.lanes.wayfinder.blockers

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
@Import(FakeAuthorizerSeam::class, BlockersFlagOnSeam::class)
class BlockersRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = "blockers-read"

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers 401 with the code unauthorized when a post has no token`() {
        val response = post(authorization = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 403 with the code forbidden when a post holds only a read token`() {
        val response = post(authorization = "Bearer $readToken")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    private fun post(authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/slices/write-example/blockers"))
            .header("Idempotency-Key", "key-1")
            .POST(HttpRequest.BodyPublishers.ofString("""{"blocker":"define-kinds","version":2}"""))
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}

@TestConfiguration(proxyBeanMethods = false)
class BlockersFlagOnSeam {
    @Bean
    @Primary
    fun blockersFlagOn(): FlagSource = { flagName -> flagName == "lanes-wayfinder" }
}
