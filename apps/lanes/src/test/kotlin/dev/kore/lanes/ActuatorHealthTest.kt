package dev.kore.lanes

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort

@SpringBootTest(webEnvironment = RANDOM_PORT)
class ActuatorHealthTest {
    @LocalServerPort
    private var port: Int = 0

    @ParameterizedTest
    @ValueSource(strings = ["/actuator/health", "/actuator/health/readiness", "/actuator/health/liveness"])
    fun `answers 200 with the status and no component details on each actuator health path, and needs no token`(path: String) {
        val response = get(path)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body())
            .contains(""""status":"UP"""")
            .doesNotContain("components")
            .doesNotContain("details")
    }

    @ParameterizedTest
    @ValueSource(strings = ["/actuator/env", "/actuator/beans", "/actuator/info"])
    fun `denies every other actuator path with no token, so none gives 200`(path: String) {
        val response = get(path)

        assertThat(response.statusCode()).isIn(401, 403)
    }

    private fun get(path: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET().build()
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
    }
}
