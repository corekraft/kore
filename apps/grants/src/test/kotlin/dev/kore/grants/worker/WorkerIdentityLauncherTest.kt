package dev.kore.grants.worker

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant

private const val BODY_PATTERN = """{%s"sandboxId":"%s","suborg":"%s","product":"kore","lane":"lane-a","idea":"idea-1","requestedBy":"launcher","egress":%s,"secrets":["github-token"],"expiresAt":"%s"}"""

private val WORKER_IDENTITY_FIELDS = listOf("workerIdentityId", "sandboxId", "suborg", "product", "lane", "idea", "requestedBy", "egress", "secrets", "expiresAt", "state")

class WorkerIdentityLauncherTest {
    private val approvals = mapOf("acme" to SuborgApprovals(egress = setOf("api-example"), secrets = setOf("github-token")))
    private val client = HttpClient.newHttpClient()
    private val json = JsonMapper()

    private fun withLauncher(test: (String) -> Unit) =
        WorkerIdentityLauncher(approvals).apply { start() }.use { test("http://127.0.0.1:${it.port}/api/v1/worker-identities") }

    private fun body(sandboxId: String, egress: String = "[\"api-example\"]", role: String = "", suborg: String = "acme"): String =
        BODY_PATTERN.format(role, sandboxId, suborg, egress, Instant.now().plus(Duration.ofHours(2)))

    private fun send(request: HttpRequest.Builder): HttpResponse<String> = client.send(request.build(), HttpResponse.BodyHandlers.ofString())

    private fun post(url: String, body: String) = send(HttpRequest.newBuilder(URI.create(url)).POST(HttpRequest.BodyPublishers.ofString(body)))

    private fun get(url: String) = send(HttpRequest.newBuilder(URI.create(url)).GET())

    private fun delete(url: String) = send(HttpRequest.newBuilder(URI.create(url)).DELETE())

    @Test
    fun `answers a sandbox lookup with the worker identity fields of the file`() = withLauncher { base ->
        val issued = post(base, body("sandbox-1"))
        val found = get("$base?sandboxId=sandbox-1")
        val identity = json.readTree(found.body())

        assertEquals(201, issued.statusCode())
        assertEquals(200, found.statusCode())
        WORKER_IDENTITY_FIELDS.forEach { field -> assertTrue(identity.has(field), "The answer lacks the field `$field`: ${found.body()}") }
        assertEquals("active", identity.text("state"), found.body())
        assertEquals(json.readTree(issued.body()).text("workerIdentityId"), identity.text("workerIdentityId"), found.body())
        assertEquals(404, get("$base?sandboxId=sandbox-unknown").statusCode())
    }

    @Test
    fun `answers an unknown sandbox with a problem that names a fix`() = withLauncher { base ->
        val unknown = get("$base?sandboxId=sandbox-unknown")
        val problem = json.readTree(unknown.body())

        assertEquals(404, problem.get("status").asInt(), unknown.body())
        assertEquals("Not Found", problem.text("title"), unknown.body())
        assertTrue(problem.text("detail").contains("sandbox-unknown"), unknown.body())
        assertTrue(problem.text("fix").contains("POST /api/v1/worker-identities"), unknown.body())
        assertFalse(problem.get("retryable").asBoolean(), unknown.body())
    }

    @Test
    fun `answers a refused name with its code and a fix`() = withLauncher { base ->
        val refused = post(base, body("sandbox-2", egress = "[\"not-approved\"]"))
        val problem = json.readTree(refused.body())

        assertEquals(422, refused.statusCode(), refused.body())
        assertEquals("GRANT_NOT_APPROVED", problem.text("code"), refused.body())
        assertTrue(problem.text("fix").isNotBlank(), refused.body())
        assertTrue(problem.text("detail").contains("not-approved"), refused.body())
        val otherSuborg = post(base, body("sandbox-7", suborg = "globex"))
        assertTrue(json.readTree(otherSuborg.body()).text("fix").contains("the suborg that the launcher started with"), otherSuborg.body())
    }

    @Test
    fun `refuses a port that is not a number and names a port`() {
        val refused = assertThrows(IllegalArgumentException::class.java) { parsePort("eighty") }

        assertTrue(refused.message.orEmpty().let { it.contains("`eighty`") && it.contains("8080") }, refused.message)
    }

    @Test
    fun `answers a body that is not JSON with a problem that names a fix`() = withLauncher { base ->
        val notJson = post(base, "{not json")
        val problem = json.readTree(notJson.body())

        assertEquals(400, notJson.statusCode(), notJson.body())
        assertEquals("The body is not JSON.", problem.text("detail"), notJson.body())
        assertTrue(problem.text("fix").contains("WorkerIdentityInput"), notJson.body())
    }

    @Test
    fun `refuses a name or role that is not a string and issues no identity`() = withLauncher { base ->
        val objectName = post(base, body("sandbox-4", egress = "[{\"name\":\"x\"}]"))
        val numberRole = post(base, body("sandbox-5", role = "\"role\":5,"))

        assertEquals(400, objectName.statusCode(), objectName.body())
        assertTrue(json.readTree(objectName.body()).text("detail").contains("egress"), objectName.body())
        assertEquals(400, numberRole.statusCode(), numberRole.body())
        assertTrue(json.readTree(numberRole.body()).text("detail").contains("role"), numberRole.body())
        assertEquals(404, get("$base?sandboxId=sandbox-4").statusCode())
        assertEquals(404, get("$base?sandboxId=sandbox-5").statusCode())
    }

    @Test
    fun `serves the read and revoke routes by worker identity id`() = withLauncher { base ->
        val id = json.readTree(post(base, body("sandbox-6")).body()).text("workerIdentityId")

        assertEquals("active", json.readTree(get("$base/$id").body()).text("state"))
        assertEquals(204, delete("$base/$id").statusCode())
        val read = get("$base/$id")
        assertEquals(200, read.statusCode())
        assertEquals("revoked", json.readTree(read.body()).text("state"), read.body())
    }

    @Test
    fun `leaves the role out of an identity whose body names none`() = withLauncher { base ->
        val issued = post(base, body("sandbox-3"))
        val found = get("$base?sandboxId=sandbox-3")

        assertEquals(201, issued.statusCode(), issued.body())
        assertEquals(200, found.statusCode(), found.body())
        assertFalse(json.readTree(found.body()).has("role"), found.body())
    }

    private fun JsonNode.text(field: String): String = get(field)?.asString() ?: ""
}
