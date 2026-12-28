package dev.kore.lanes.probe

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
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class)
class ProbeRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("probe", "read").joinToString("-")
    private val makeClaimToken = listOf("probe", "make-claim").joinToString("-")
    private val unknownToken = listOf("probe", "unknown").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers 401 with the code unauthorized when the call has no token`() {
        val response = get(authorization = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 401 with the code unauthorized when the token is unknown, and does not repeat it`() {
        val response = get(authorization = "Bearer $unknownToken")

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
        assertThat(response.body()).doesNotContain(unknownToken)
    }

    @Test
    fun `answers 403 with the code forbidden when the token holds only make-claim`() {
        val response = get(authorization = "Bearer $makeClaimToken")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 200 when the token holds the read scope`() {
        val response = get(authorization = "Bearer $readToken")

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo("""{"status":"ok"}""")
    }

    private fun get(authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/probe/read")).GET()
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
