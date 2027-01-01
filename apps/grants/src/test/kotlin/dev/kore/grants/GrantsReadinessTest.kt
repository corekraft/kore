package dev.kore.grants

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder

class GrantsReadinessTest {
    @Test
    fun `readiness is down and liveness is up when the database refuses connections`() {
        val databaseUrl =
            listOf("jdbc:postgresql://", "127.0.0.1:1", "/grants?sslmode=require")
                .joinToString("")
        val context =
            SpringApplicationBuilder(Application::class.java)
                .properties(
                    "server.port=0",
                    "spring.datasource.url=$databaseUrl",
                    "spring.datasource.username=grants",
                    "spring.datasource.password=made-up",
                )
                .run()

        try {
            val port = checkNotNull(context.environment.getProperty("local.server.port")) { "Spring Boot did not publish local.server.port." }.toInt()
            val readiness = get(port, "/actuator/health/readiness")
            assertEquals(503, readiness.statusCode())
            assertEquals("""{"status":"DOWN"}""", readiness.body())
            val liveness = get(port, "/actuator/health/liveness")
            assertEquals(200, liveness.statusCode())
            assertEquals("""{"status":"UP"}""", liveness.body())
        } finally {
            context.close()
        }
    }

    private fun get(port: Int, path: String): HttpResponse<String> {
        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
                .timeout(Duration.ofSeconds(15))
                .GET()
                .build()

        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
    }
}
