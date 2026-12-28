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
class AdmissionsRouteStorageFailureTest {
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
    fun `returns 503 admission-storage-failed when storage fails during admit`() {
        val body = """{"suborg":"factory","product":"lanes","lane":"routes","cpuMillis":1000,"memoryMiB":1024,"services":[],"attempt":1}"""
        val response = send("PUT", "storage-fail", admitToken, body)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"admission-storage-failed\"")
        assertThat(response.body()).contains("Wait a moment and retry the call")
    }

    @Test
    fun `returns 503 admission-storage-failed when storage fails during release`() {
        val response = send("DELETE", "storage-fail", admitToken, query = "?attempt=1")

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"admission-storage-failed\"")
    }

    @Test
    fun `returns 503 admission-storage-failed when storage fails during read`() {
        val response = send("GET", "storage-fail", admitToken)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"admission-storage-failed\"")
    }

    private fun send(method: String, id: String, token: String?, body: String = "", query: String = ""): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/admissions/$id$query"))
            .header("Content-Type", "application/json")
            .method(method, HttpRequest.BodyPublishers.ofString(body))
        if (token != null) builder.header("Authorization", "Bearer $token")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
