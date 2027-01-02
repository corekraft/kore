package dev.kore.lanes.wayfinder.intake

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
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
@Import(FakeAuthorizerSeam::class, IntakeRouteSeam::class)
class ReadIssueRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("wayfinder", "read").joinToString("-")
    private val makeClaimToken = listOf("wayfinder", "make-claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers 200 with the author login and account type through the real filter chain for a read token`() {
        val response = get(authorization = "Bearer $readToken")

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).contains("\"authorLogin\":\"junners\"")
        assertThat(response.body()).contains("\"authorType\":\"User\"")
    }

    @Test
    fun `answers 401 with the code unauthorized through the real filter chain when the call has no token`() {
        val response = get(authorization = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 403 with the code forbidden through the real filter chain when the token holds only make-claim`() {
        val response = get(authorization = "Bearer $makeClaimToken")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 400 with the code bad-request through the real filter chain for an issue number that is not a number`() {
        val response = get(authorization = "Bearer $readToken", path = "/wayfinder/intake/abc")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    private fun get(authorization: String?, path: String = "/wayfinder/intake/1"): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET()
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}

class IntakeFakePort : GitHubPort by FakeGitHubPort() {
    override fun issue(number: Int): GitHubResult<IssueView> =
        GitHubResult.Done(
            IssueView(
                number = number,
                state = IssueState.OPEN,
                labels = emptyList(),
                assignees = emptyList(),
                subIssueCount = 0,
                openBlockers = emptyList(),
                title = "Read one issue",
                text = "Test issue 1.",
                authorLogin = "junners",
                authorType = "User",
            ),
        )
}

@TestConfiguration(proxyBeanMethods = false)
class IntakeRouteSeam {
    @Bean
    @Primary
    fun intakeFlagsOn(): FlagSource = { flagName -> flagName == "lanes-wayfinder" || flagName == "lanes-claims" }

    @Bean
    @Primary
    fun intakeFakePort(): GitHubPort = IntakeFakePort()
}
