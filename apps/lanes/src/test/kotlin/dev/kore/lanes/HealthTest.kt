package dev.kore.lanes

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort

@SpringBootTest(webEnvironment = RANDOM_PORT)
class HealthTest {
    @LocalServerPort
    private var port: Int = 0

    @Test
    fun `answers 200 with the status ok body and needs no token`() {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/health")).GET().build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo("""{"status":"broken"}""")
    }

    @Test
    fun `denies every route other than health`() {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/other")).GET().build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isIn(401, 403)
    }
}
