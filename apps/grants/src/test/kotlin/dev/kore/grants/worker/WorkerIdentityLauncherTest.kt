package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import java.time.Duration

class WorkerIdentityLauncherTest {
    @Test
    fun `serves the sandbox lookup as the file shapes it`() {
        val approvals = mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")))
        val expiresAt = Instant.now().plus(Duration.ofHours(2))
        val body = """
            {"sandboxId":"sandbox-1","suborg":"acme","product":"kore","lane":"lane-a","idea":"idea-1",
             "requestedBy":"agent-7","egress":["api-example"],"secrets":["github-token"],"expiresAt":"$expiresAt"}
        """.trimIndent()
        val client = HttpClient.newHttpClient()

        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val issued = client.send(
                HttpRequest.newBuilder(URI.create(base)).POST(HttpRequest.BodyPublishers.ofString(body)).build(),
                HttpResponse.BodyHandlers.ofString(),
            )
            val found = client.send(
                HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-1")).GET().build(),
                HttpResponse.BodyHandlers.ofString(),
            )
            val unknown = client.send(
                HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-unknown")).GET().build(),
                HttpResponse.BodyHandlers.ofString(),
            )

            assertEquals(201, issued.statusCode())
            assertEquals(200, found.statusCode())
            assertTrue(found.body().contains("\"state\":\"active\""), found.body())
            assertTrue(found.body().contains(issued.body().substringAfter("\"workerIdentityId\":\"").substringBefore("\"")), found.body())
            assertEquals(404, unknown.statusCode())
        }
    }
}
