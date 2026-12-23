package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import java.time.Duration

private const val BODY_PATTERN = """
    {"sandboxId":"%s","suborg":"acme","product":"kore","lane":"lane-a","idea":"idea-1",
     "requestedBy":"agent-7","egress":["%s"],"secrets":["github-token"],"expiresAt":"%s"}
"""

private val WORKER_IDENTITY_FIELDS = listOf(
    "workerIdentityId",
    "sandboxId",
    "suborg",
    "product",
    "lane",
    "idea",
    "requestedBy",
    "egress",
    "secrets",
    "expiresAt",
    "state",
)

class WorkerIdentityLauncherTest {
    private val approvals = mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")))
    private val client = HttpClient.newHttpClient()
    private val json = JsonMapper()

    private fun body(sandboxId: String, egress: String = "api-example"): String =
        BODY_PATTERN.format(sandboxId, egress, Instant.now().plus(Duration.ofHours(2)))

    private fun send(request: HttpRequest.Builder): HttpResponse<String> =
        client.send(request.build(), HttpResponse.BodyHandlers.ofString())

    @Test
    fun `answers a sandbox lookup with the worker identity fields of the file`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val issued = send(HttpRequest.newBuilder(URI.create(base)).POST(HttpRequest.BodyPublishers.ofString(body("sandbox-1"))))
            val found = send(HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-1")).GET())
            val unknown = send(HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-unknown")).GET())

            assertEquals(201, issued.statusCode())
            assertEquals(200, found.statusCode())
            val identity = json.readTree(found.body())
            WORKER_IDENTITY_FIELDS.forEach { field ->
                assertTrue(identity.has(field), "The answer lacks the field `$field`: ${found.body()}")
            }
            assertEquals("active", identity.text("state"), found.body())
            assertEquals(json.readTree(issued.body()).text("workerIdentityId"), identity.text("workerIdentityId"), found.body())
            assertEquals(404, unknown.statusCode())
        }
    }

    @Test
    fun `answers an unknown sandbox with a problem that names a fix`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val unknown = send(HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-unknown")).GET())

            val problem = json.readTree(unknown.body())
            assertEquals(404, problem.get("status").asInt(), unknown.body())
            assertEquals("Not Found", problem.text("title"), unknown.body())
            assertTrue(problem.text("detail").contains("sandbox-unknown"), unknown.body())
            assertTrue(problem.text("fix").contains("POST /api/v1/worker-identities"), unknown.body())
            assertFalse(problem.get("retryable").asBoolean(), unknown.body())
        }
    }

    @Test
    fun `answers a refused name with its code and a fix`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val refused = send(
                HttpRequest.newBuilder(URI.create(base)).POST(HttpRequest.BodyPublishers.ofString(body("sandbox-2", egress = "not-approved"))),
            )

            val problem = json.readTree(refused.body())
            assertEquals(422, refused.statusCode(), refused.body())
            assertEquals("GRANT_NOT_APPROVED", problem.text("code"), refused.body())
            assertTrue(problem.text("fix").isNotBlank(), refused.body())
            assertTrue(problem.text("detail").contains("not-approved"), refused.body())
        }
    }

    @Test
    fun `answers a body that is not JSON with a problem that names a fix`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val notJson = send(HttpRequest.newBuilder(URI.create(base)).POST(HttpRequest.BodyPublishers.ofString("{not json")))

            val problem = json.readTree(notJson.body())
            assertEquals(400, notJson.statusCode(), notJson.body())
            assertEquals("The body is not JSON.", problem.text("detail"), notJson.body())
            assertTrue(problem.text("fix").contains("WorkerIdentityInput"), notJson.body())
        }
    }

    @Test
    fun `refuses a name or role that is not a string with a problem that names the field`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            val objectName = send(
                HttpRequest.newBuilder(URI.create(base)).POST(
                    HttpRequest.BodyPublishers.ofString(body("sandbox-4", egress = "x").replace("[\"x\"]", "[{\"name\":\"x\"}]")),
                ),
            )
            val numberRole = send(
                HttpRequest.newBuilder(URI.create(base)).POST(
                    HttpRequest.BodyPublishers.ofString(body("sandbox-5").replace("\"sandboxId\"", "\"role\":5,\"sandboxId\"")),
                ),
            )

            assertEquals(400, objectName.statusCode(), objectName.body())
            assertTrue(json.readTree(objectName.body()).text("detail").contains("egress"), objectName.body())
            assertEquals(400, numberRole.statusCode(), numberRole.body())
            assertTrue(json.readTree(numberRole.body()).text("detail").contains("role"), numberRole.body())
        }
    }

    @Test
    fun `leaves the role out of an identity whose body names none`() {
        WorkerIdentityLauncher(approvals).apply { start() }.use { launcher ->
            val base = "http://127.0.0.1:${launcher.port}/api/v1/worker-identities"
            send(HttpRequest.newBuilder(URI.create(base)).POST(HttpRequest.BodyPublishers.ofString(body("sandbox-3"))))
            val found = send(HttpRequest.newBuilder(URI.create("$base?sandboxId=sandbox-3")).GET())

            assertFalse(json.readTree(found.body()).has("role"), found.body())
        }
    }

    private fun JsonNode.text(field: String): String = get(field)?.asString() ?: ""
}
