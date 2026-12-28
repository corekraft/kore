package dev.kore.lanes.admission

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

@SpringBootTest(
    webEnvironment = RANDOM_PORT,
    properties = ["lanes.admission.node-cpu-millis=2000", "lanes.admission.node-memory-mib=4096"],
)
@Import(FakeAuthorizerSeam::class, AdmissionsFlagOnSeam::class)
class AdmissionsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val admitToken = listOf("admissions", "admit").joinToString("-")
    private val readToken = listOf("admissions", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(admitToken, "caller", setOf("admit"))
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers start, then wait when the node is full, and a DELETE lets the waiter start`() {
        val first = send("PUT", "first", admitToken, shape(2000))
        val second = send("PUT", "second", admitToken, shape(1000))
        val released = send("DELETE", "first", admitToken, query = "?attempt=1")
        val after = send("GET", "second", admitToken)

        assertThat(first.body()).contains("\"admission\":\"start\"")
        assertThat(second.body()).contains("\"admission\":\"wait\"", "CPU")
        assertThat(released.statusCode()).isEqualTo(204)
        assertThat(after.body()).contains("\"admission\":\"start\"")
        send("DELETE", "second", admitToken, query = "?attempt=1")
    }

    @Test
    fun `keeps a newer admission against a delayed DELETE of an older attempt`() {
        send("PUT", "delayed", admitToken, shape(1000, attempt = 2))

        val delayed = send("DELETE", "delayed", admitToken, query = "?attempt=1")
        val after = send("GET", "delayed", admitToken)

        assertThat(delayed.statusCode()).isEqualTo(204)
        assertThat(after.body()).contains("\"admission\":\"start\"")
        send("DELETE", "delayed", admitToken, query = "?attempt=2")
    }

    @Test
    fun `refuses a late put of a released attempt with 409 and holds no capacity, and starts a retry with the next attempt`() {
        send("PUT", "late", admitToken, shape(2000, attempt = 1))
        send("DELETE", "late", admitToken, query = "?attempt=1")

        val late =send("PUT", "late", admitToken, shape(2000, attempt = 1))
        val other = send("PUT", "other", admitToken, shape(2000, attempt = 1))
        send("DELETE", "other", admitToken, query = "?attempt=1")
        val retry = send("PUT", "late", admitToken, shape(2000, attempt = 2))

        assertThat(late.statusCode()).isEqualTo(409)
        assertThat(late.body()).contains("\"code\":\"attempt-stale\"", "attempt above 1")
        assertThat(other.body()).contains("\"admission\":\"start\"")
        assertThat(retry.body()).contains("\"admission\":\"start\"")
        send("DELETE", "late", admitToken, query = "?attempt=2")
    }

    @Test
    fun `names the attempt above which a conflicting call starts, and a call with that attempt starts`() {
        send("PUT", "conflict", admitToken, shape(1000, attempt = 1))

        val conflict = send("PUT", "conflict", admitToken, shape(1500, attempt = 2))
        val released = send("DELETE", "conflict", admitToken, query = "?attempt=1")
        val retry = send("PUT", "conflict", admitToken, shape(1000, attempt = 3))

        assertThat(conflict.statusCode()).isEqualTo(409)
        assertThat(conflict.body()).contains("\"code\":\"shape-conflict\"", "attempt above 2")
        assertThat(released.statusCode()).isEqualTo(204)
        assertThat(retry.body()).contains("\"admission\":\"start\"")
        send("DELETE", "conflict", admitToken, query = "?attempt=3")
    }

    @Test
    fun `answers 401 on each route to a call with no token`() {
        listOf("PUT", "GET", "DELETE").forEach { method ->
            val response = send(method, "anonymous", null, shape(1000))

            assertThat(response.statusCode()).describedAs(method).isEqualTo(401)
            assertThat(response.body()).contains("\"code\":\"unauthorized\"")
        }
    }

    @Test
    fun `answers 403 on each route to a token without the admit scope`() {
        listOf("PUT", "GET", "DELETE").forEach { method ->
            val response = send(method, "outside", readToken, shape(1000))

            assertThat(response.statusCode()).describedAs(method).isEqualTo(403)
            assertThat(response.body()).contains("\"code\":\"forbidden\"")
        }
    }

    private fun send(method: String, id: String, token: String?, body: String = "", query: String = ""): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/admissions/$id$query"))
            .header("Content-Type", "application/json")
            .method(method, HttpRequest.BodyPublishers.ofString(body))
        if (token != null) builder.header("Authorization", "Bearer $token")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun shape(cpuMillis: Int, attempt: Int = 1) =
        """{"suborg":"factory","product":"lanes","lane":"routes","cpuMillis":$cpuMillis,"memoryMiB":1024,"services":[],"attempt":$attempt}"""
}
