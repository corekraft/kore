package dev.kore.lanes.wayfinder.turns

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.wayfinder.accept.AcceptFlagOnSeam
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
@Import(FakeAuthorizerSeam::class, AcceptFlagOnSeam::class)
class PacketRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val claimToken = "packet-make-claim"

    @BeforeEach
    fun grantTheTokenOfEachTest() {
        authorizer.clear()
        authorizer.grant(claimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `reaches the packet route through the filter chain, which answers 503 while no Lanes database is set`() {
        val response = send("Bearer $claimToken")

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    @Test
    fun `answers 401 on the packet route when the call has no token`() {
        val response = send(null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    private fun send(authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/slices/10079/packet"))
            .GET()
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
