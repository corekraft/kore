package dev.kore.lanes.admission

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
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class AdmissionsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var ledger: AdmissionLedger

    @Test
    fun `answers 404 on the three routes and admits nothing while the flag is off`() {
        val token = listOf("admissions", "off").joinToString("-")
        authorizer.grant(token, "caller-off", setOf("admit"))

        listOf("PUT", "GET", "DELETE").forEach { method ->
            assertThat(send(method, "off", token, shape(1000)).statusCode()).describedAs(method).isEqualTo(404)
        }
        assertThat(ledger.get("off")).isNull()
    }

    private fun send(method: String, id: String, token: String?, body: String = ""): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/admissions/$id"))
            .header("Content-Type", "application/json")
            .method(method, HttpRequest.BodyPublishers.ofString(body))
        if (token != null) builder.header("Authorization", "Bearer $token")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun shape(cpuMillis: Int) =
        """{"suborg":"factory","product":"lanes","lane":"routes","cpuMillis":$cpuMillis,"memoryMiB":1024,"services":[]}"""
}
