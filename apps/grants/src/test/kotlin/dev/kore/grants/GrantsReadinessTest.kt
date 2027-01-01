package dev.kore.grants

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class GrantsReadinessTest {
    @Test
    fun `readiness is down and liveness is up when the database refuses connections`(output: CapturedOutput) {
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
            val port = checkNotNull(context.environment.getProperty("local.server.port")) { "Spring Boot did not publish local.server.port. Read GrantsReadinessTest.kt and check that the test sets server.port=0." }.toInt()
            val readiness = get(port, "/actuator/health/readiness")
            assertEquals(
                503,
                readiness.statusCode(),
                "The readiness response at /actuator/health/readiness is not 503 when the database refuses connections. Read apps/grants/src/main/resources/application.yaml and check that management.endpoint.health.group.readiness.include includes db.",
            )
            assertEquals(
                """{"status":"DOWN"}""",
                readiness.body(),
                "The readiness response body is not the JSON with status DOWN. Read apps/grants/src/main/resources/application.yaml and check that management.endpoint.health.group.readiness.include includes db.",
            )
            assertTrue(output.all.contains("DataSource health check failed")) {
                "The readiness check does not log its failed database check. Read apps/grants/src/test/kotlin/dev/kore/grants/GrantsReadinessTest.kt and check that the test uses CapturedOutput, and read apps/grants/src/main/resources/application.yaml and check that the readiness group includes db."
            }
            assertTrue(output.all.contains("Connection refused")) {
                "The readiness check does not log the refused database connection. Read apps/grants/src/test/kotlin/dev/kore/grants/GrantsReadinessTest.kt and check that the test keeps the database down at 127.0.0.1:1."
            }
            val liveness = get(port, "/actuator/health/liveness")
            assertEquals(
                200,
                liveness.statusCode(),
                "The liveness response at /actuator/health/liveness is not 200 when the database refuses connections. Read apps/grants/src/main/resources/application.yaml and check that management.endpoint.health.group.liveness.include does not include db.",
            )
            assertEquals(
                """{"status":"UP"}""",
                liveness.body(),
                "The liveness response body is not the JSON with status UP. Read apps/grants/src/main/resources/application.yaml and check that management.endpoint.health.group.liveness.include lists livenessState only.",
            )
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
