package dev.kore.lanes.lane_records

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.security.ProductClaim
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, LaneRecordsFlagOnSeam::class)
class LaneRecordsRouteNoDatabaseTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("lane", "records", "no", "db", "read").joinToString("-")
    private val writeToken = listOf("lane", "records", "no", "db", "write").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read-lane-record"), ProductClaim.One("nodb-alpha"))
        authorizer.grant(writeToken, "caller", setOf("write-lane-record"), ProductClaim.One("nodb-alpha"))
    }

    @Test
    fun `answers 503 with the code no-durable-store to a read and a write with no data source`() {
        val write = call("PUT", "/lanes/nodb-alpha/record", writeToken, """{"brief":"No database brief","version":0}""")
        val read = call("GET", "/lanes/nodb-alpha/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(503)
        assertThat(write.body()).contains("\"code\":\"no-durable-store\"")
        assertThat(read.statusCode()).isEqualTo(503)
        assertThat(read.body()).contains("\"code\":\"no-durable-store\"")
    }

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        if (method == "PUT") builder.header("Idempotency-Key", UUID.randomUUID().toString())
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
