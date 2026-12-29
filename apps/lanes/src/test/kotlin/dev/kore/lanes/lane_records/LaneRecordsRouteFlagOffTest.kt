package dev.kore.lanes.lane_records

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
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class LaneRecordsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("lane", "records", "off", "read").joinToString("-")
    private val writeToken = listOf("lane", "records", "off", "write").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read-lane-record"))
        authorizer.grant(writeToken, "caller", setOf("write-lane-record"))
    }

    @Test
    fun `answers 404 to a write and a read with the right scopes while the flag is off`() {
        val write = call("PUT", "/lanes/off-alpha/record", writeToken, """{"brief":"Off brief"}""")
        val read = call("GET", "/lanes/off-alpha/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(404)
        assertThat(write.body()).isEmpty()
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).isEmpty()
    }

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
