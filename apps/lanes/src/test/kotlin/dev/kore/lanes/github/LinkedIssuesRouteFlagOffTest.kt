package dev.kore.lanes.github

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, LinkedIssuesPortSpySeam::class)
class LinkedIssuesRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var spyPort: GitHubPort

    @Test
    fun `answers 404 and does not call the port while the flag is off`() {
        val token = listOf("linked", "off").joinToString("-")
        authorizer.grant(token, setOf("read"))

        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/pull-requests/linked-issues?product=alpha"))
                .header("Authorization", "Bearer $token")
                .GET()
                .build()
        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        verifyNoInteractions(spyPort)
    }

    @Test
    fun `answers 404, not 401, to a call with no token while the flag is off, so the permit changes no answer`() {
        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/pull-requests/linked-issues?product=alpha"))
                .GET()
                .build()
        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        verifyNoInteractions(spyPort)
    }
}
