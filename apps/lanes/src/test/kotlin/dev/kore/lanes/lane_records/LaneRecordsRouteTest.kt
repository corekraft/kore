package dev.kore.lanes.lane_records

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

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, LaneRecordsFlagOnSeam::class, LaneRecordsDatabaseSeam::class, LaneRecordsStoreSeam::class)
class LaneRecordsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @BeforeEach
    fun clearTheTokensOfEachTest() {
        authorizer.clear()
    }

    @Test
    fun `stores and reads a brief for a product`() {
        val body = """{"brief":"This is my lane brief"}"""

        val write = call("PUT", "/lanes/route-brief/record", writeTokenOf("route-brief"), body)
        val read = call("GET", "/lanes/route-brief/record", readTokenOf("route-brief"), null)

        assertThat(write.statusCode()).isEqualTo(200)
        assertThat(write.body()).contains("\"brief\":\"This is my lane brief\"", "\"product\":\"route-brief\"")
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo(write.body())
    }

    @Test
    fun `stores and reads a state for a product`() {
        val body = """{"state":"current state data"}"""

        val write = call("PUT", "/lanes/route-state/record", writeTokenOf("route-state"), body)
        val read = call("GET", "/lanes/route-state/record", readTokenOf("route-state"), null)

        assertThat(write.statusCode()).isEqualTo(200)
        assertThat(write.body()).contains("\"state\":\"current state data\"", "\"product\":\"route-state\"")
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo(write.body())
    }

    @Test
    fun `stores both brief and state for a product and updates independently`() {
        val briefBody = """{"brief":"Initial brief"}"""
        val stateBody = """{"state":"Initial state"}"""

        call("PUT", "/lanes/route-both/record", writeTokenOf("route-both"), briefBody)
        call("PUT", "/lanes/route-both/record", writeTokenOf("route-both"), stateBody)
        val read = call("GET", "/lanes/route-both/record", readTokenOf("route-both"), null)

        assertThat(read.body()).contains("\"brief\":\"Initial brief\"", "\"state\":\"Initial state\"")
    }

    @Test
    fun `refuses a write and a read when the product is not a slug`() {
        val write = call("PUT", "/lanes/Not_A_Slug/record", writeTokenOf("Not_A_Slug"), """{"brief":"Valid brief"}""")
        val read = call("GET", "/lanes/Not_A_Slug/record", readTokenOf("Not_A_Slug"), null)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"bad-request\"", "slug")
        assertThat(read.statusCode()).isEqualTo(400)
        assertThat(read.body()).contains("\"code\":\"bad-request\"", "slug")
    }

    @Test
    fun `returns 404 when reading a product with no record`() {
        val read = call("GET", "/lanes/route-nonexistent/record", readTokenOf("route-nonexistent"), null)

        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a brief larger than 32768 bytes`() {
        val largeBrief = "x".repeat(32769)
        val body = """{"brief":"$largeBrief"}"""

        val write = call("PUT", "/lanes/route-large-brief/record", writeTokenOf("route-large-brief"), body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"", "brief")
    }

    @Test
    fun `refuses a state larger than 32768 bytes`() {
        val largeState = "x".repeat(32769)
        val body = """{"state":"$largeState"}"""

        val write = call("PUT", "/lanes/route-large-state/record", writeTokenOf("route-large-state"), body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"", "state")
    }

    @Test
    fun `refuses a brief with a secret pattern`() {
        val secretBrief = "My password is Bearer verylongsecrettoken1234"
        val body = """{"brief":"$secretBrief"}"""

        val write = call("PUT", "/lanes/route-secret-brief/record", writeTokenOf("route-secret-brief"), body)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "token-shape")
    }

    @Test
    fun `refuses a state with a private key`() {
        val privateKeyState = "-----BEGIN RSA PRIVATE KEY-----"
        val body = """{"state":"$privateKeyState"}"""

        val write = call("PUT", "/lanes/route-secret-state/record", writeTokenOf("route-secret-state"), body)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "private-key")
    }

    @Test
    fun `refuses a brief with a home directory path`() {
        val briefWithPath = "Check /home/user/.config/secret"
        val body = """{"brief":"$briefWithPath"}"""

        val write = call("PUT", "/lanes/route-path-brief/record", writeTokenOf("route-path-brief"), body)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "private-path")
    }

    @Test
    fun `refuses write without the write-lane-record scope`() {
        val body = """{"brief":"Authorized brief"}"""
        val withoutScopeToken = grant("route-wrong-scope", "some-other-scope")

        val withoutToken = call("PUT", "/lanes/route-no-auth/record", null, body)
        val withoutScope = call("PUT", "/lanes/route-wrong-scope/record", withoutScopeToken, body)
        val withReadOnly = call("PUT", "/lanes/route-read-only/record", readTokenOf("route-read-only"), body)

        assertThat(withoutToken.statusCode()).isEqualTo(401)
        assertThat(withoutScope.statusCode()).isEqualTo(403)
        assertThat(withReadOnly.statusCode()).isEqualTo(403)
    }

    @Test
    fun `refuses read without the read-lane-record scope`() {
        val writeBody = """{"brief":"Setup"}"""
        call("PUT", "/lanes/route-read-auth/record", writeTokenOf("route-read-auth"), writeBody)
        val withoutScopeToken = grant("route-read-auth", "some-other-scope")

        val withoutToken = call("GET", "/lanes/route-read-auth/record", null, null)
        val withoutScope = call("GET", "/lanes/route-read-auth/record", withoutScopeToken, null)
        val withWriteOnly = call("GET", "/lanes/route-read-auth/record", writeTokenOf("route-read-auth"), null)

        assertThat(withoutToken.statusCode()).isEqualTo(401)
        assertThat(withoutScope.statusCode()).isEqualTo(403)
        assertThat(withWriteOnly.statusCode()).isEqualTo(403)
    }

    @Test
    fun `refuses a read and a write of the lane of another product`() {
        val body = """{"brief":"Brief of the other lane"}"""
        val ownerToken = writeTokenOf("route-own-product")

        val write = call("PUT", "/lanes/route-other-lane/record", ownerToken, body)
        val read = call("GET", "/lanes/route-other-lane/record", readTokenOf("route-own-product"), null)
        val stored = call("GET", "/lanes/route-other-lane/record", readTokenOf("route-other-lane"), null)

        assertThat(write.statusCode()).isEqualTo(403)
        assertThat(write.body()).contains("\"code\":\"forbidden\"", "route-other-lane")
        assertThat(read.statusCode()).isEqualTo(403)
        assertThat(stored.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a person token with no product claim, for a read and a write`() {
        val personToken = grant(null, "read-lane-record", "write-lane-record")
        val body = """{"brief":"Person brief"}"""

        val write = call("PUT", "/lanes/route-person/record", personToken, body)
        val read = call("GET", "/lanes/route-person/record", personToken, null)

        assertThat(write.statusCode()).isEqualTo(403)
        assertThat(write.body()).contains("\"code\":\"forbidden\"", "kore_product")
        assertThat(read.statusCode()).isEqualTo(403)
        assertThat(read.body()).contains("\"code\":\"forbidden\"", "kore_product")
    }

    @Test
    fun `refuses a token that names its product but lacks the write-lane-record scope`() {
        val tokenWithoutScope = grant("route-scope-less", "read-lane-record")
        val body = """{"brief":"Brief without the scope"}"""

        val write = call("PUT", "/lanes/route-scope-less/record", tokenWithoutScope, body)

        assertThat(write.statusCode()).isEqualTo(403)
        assertThat(write.body()).contains("\"code\":\"forbidden\"", "write-lane-record")
        assertThat(call("GET", "/lanes/route-scope-less/record", readTokenOf("route-scope-less"), null).statusCode())
            .isEqualTo(404)
    }

    @Test
    fun `accepts an empty body for a write and returns the existing record`() {
        val body = """{"brief":"Initial"}"""
        call("PUT", "/lanes/route-empty-write/record", writeTokenOf("route-empty-write"), body)

        val emptyWrite = call("PUT", "/lanes/route-empty-write/record", writeTokenOf("route-empty-write"), "")
        val nullWrite = call("PUT", "/lanes/route-empty-write/record", writeTokenOf("route-empty-write"), null)

        assertThat(emptyWrite.statusCode()).isEqualTo(200)
        assertThat(emptyWrite.body()).contains("\"brief\":\"Initial\"")
        assertThat(nullWrite.statusCode()).isEqualTo(200)
        assertThat(nullWrite.body()).contains("\"brief\":\"Initial\"")
    }

    @Test
    fun `refuses invalid JSON and stores nothing`() {
        val invalidJson = call("PUT", "/lanes/route-invalid-json/record", writeTokenOf("route-invalid-json"), "not json")

        assertThat(invalidJson.statusCode()).isEqualTo(400)
        assertThat(invalidJson.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-invalid-json/record", readTokenOf("route-invalid-json"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a JSON array and stores nothing`() {
        val arrayJson = call("PUT", "/lanes/route-array-json/record", writeTokenOf("route-array-json"), """[{"brief":"test"}]""")

        assertThat(arrayJson.statusCode()).isEqualTo(400)
        assertThat(arrayJson.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-array-json/record", readTokenOf("route-array-json"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a request with neither brief nor state and stores nothing`() {
        val emptyObject = call("PUT", "/lanes/route-empty-object/record", writeTokenOf("route-empty-object"), "{}")

        assertThat(emptyObject.statusCode()).isEqualTo(400)
        assertThat(emptyObject.body()).contains("\"code\":\"bad-request\"", "brief", "state")
        val read = call("GET", "/lanes/route-empty-object/record", readTokenOf("route-empty-object"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a brief that is not a string and stores nothing`() {
        val numberBrief = call("PUT", "/lanes/route-number-brief/record", writeTokenOf("route-number-brief"), """{"brief":123}""")

        assertThat(numberBrief.statusCode()).isEqualTo(400)
        assertThat(numberBrief.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-number-brief/record", readTokenOf("route-number-brief"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses a state that is not a string and stores nothing`() {
        val objectState = call(
            "PUT",
            "/lanes/route-object-state/record",
            writeTokenOf("route-object-state"),
            """{"state":{"nested":"object"}}""",
        )

        assertThat(objectState.statusCode()).isEqualTo(400)
        assertThat(objectState.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-object-state/record", readTokenOf("route-object-state"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses when brief is too large and state is valid, storing neither`() {
        val largeBrief = "x".repeat(32769)
        val body = """{"brief":"$largeBrief","state":"valid"}"""
        val write = call("PUT", "/lanes/route-large-then-valid/record", writeTokenOf("route-large-then-valid"), body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"")
        val read = call("GET", "/lanes/route-large-then-valid/record", readTokenOf("route-large-then-valid"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    @Test
    fun `refuses when brief is valid but state has a secret, storing neither`() {
        val body = """{"brief":"valid brief","state":"-----BEGIN RSA PRIVATE KEY-----"}"""
        val write = call("PUT", "/lanes/route-valid-then-secret/record", writeTokenOf("route-valid-then-secret"), body)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"")
        val read = call("GET", "/lanes/route-valid-then-secret/record", readTokenOf("route-valid-then-secret"), null)
        assertThat(read.statusCode()).isEqualTo(404)
    }

    private fun writeTokenOf(product: String): String = grant(product, "write-lane-record")

    private fun readTokenOf(product: String): String = grant(product, "read-lane-record")

    private fun grant(product: String?, vararg scopes: String): String {
        val token = listOf("lane", "records", product ?: "person", scopes.joinToString("-")).joinToString("-")
        authorizer.grant(token, "caller", scopes.toSet(), product)
        return token
    }

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
