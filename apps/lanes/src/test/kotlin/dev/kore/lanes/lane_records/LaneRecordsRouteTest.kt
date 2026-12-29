package dev.kore.lanes.lane_records

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.security.ProductClaim
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, LaneRecordsFlagOnSeam::class)
class LaneRecordsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var flags: LaneRecordsFlagOnSeam

    private val readToken = listOf("lane", "records", "read").joinToString("-")
    private val writeToken = listOf("lane", "records", "write").joinToString("-")
    private val wrongScopeToken = listOf("lane", "records", "wrong").joinToString("-")

    @BeforeEach
    fun resetTheTokensOfEachTest() {
        flags.viewOn = false
        authorizer.clear()
    }

    @Test
    fun `stores and reads a brief for a product`() {
        val body = """{"brief":"This is my lane brief","version":0}"""

        val write = call("PUT", "/lanes/route-brief/record", tokenWithProduct("write-lane-record", "route-brief"), body)
        val read = call("GET", "/lanes/route-brief/record", tokenWithProduct("read-lane-record", "route-brief"), null)

        assertThat(write.statusCode()).isEqualTo(200)
        assertThat(write.body()).contains("\"brief\":\"This is my lane brief\"", "\"product\":\"route-brief\"")
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo(write.body())
    }

    @Test
    fun `answers 200 with the stored record on a read while the flags lanes-view and lanes-lane-records are both on`() {
        flags.viewOn = true
        val body = """{"brief":"This is my lane brief with the lanes view on","version":0}"""

        val write = call("PUT", "/lanes/route-view-on/record", writeToken, body)
        val read = call("GET", "/lanes/route-view-on/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(200)
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body())
            .contains("\"brief\":\"This is my lane brief with the lanes view on\"", "\"product\":\"route-view-on\"")
    }

    @Test
    fun `stores and reads a state for a product`() {
        val body = """{"state":"current state data","version":0}"""

        val write = call("PUT", "/lanes/route-state/record", writeToken, body)
        val read = call("GET", "/lanes/route-state/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(200)
        assertThat(write.body()).contains("\"state\":\"current state data\"", "\"product\":\"route-state\"")
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo(write.body())
    }

    @Test
    fun `stores both brief and state for a product and updates independently`() {
        val briefBody = """{"brief":"Initial brief","version":0}"""
        val stateBody = """{"state":"Initial state","version":1}"""

        call("PUT", "/lanes/route-both/record", writeToken, briefBody)
        call("PUT", "/lanes/route-both/record", writeToken, stateBody)
        val read = call("GET", "/lanes/route-both/record", readToken, null)

        assertThat(read.body()).contains("\"brief\":\"Initial brief\"", "\"state\":\"Initial state\"")
    }

    @Test
    fun `answers 409 with the code version-stale to a late call with an old version and keeps the newer brief`() {
        call("PUT", "/lanes/route-stale/record", writeToken, """{"brief":"Newer brief","version":0}""")

        val late = call("PUT", "/lanes/route-stale/record", writeToken, """{"brief":"Older brief","version":0}""")
        val read = call("GET", "/lanes/route-stale/record", readToken, null)

        assertThat(late.statusCode()).isEqualTo(409)
        assertThat(late.body()).contains("\"code\":\"version-stale\"")
        assertThat(read.body()).contains("\"brief\":\"Newer brief\"")
    }

    @Test
    fun `refuses a write and a read when the product is not a slug`() {
        val write = call("PUT", "/lanes/Not_A_Slug/record", writeToken, """{"brief":"Valid brief","version":0}""")
        val read = call("GET", "/lanes/Not_A_Slug/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"bad-request\"", "slug")
        assertThat(read.statusCode()).isEqualTo(400)
        assertThat(read.body()).contains("\"code\":\"bad-request\"", "slug")
    }

    @Test
    fun `answers 404 with the code lane-record-not-found when reading a product with no record`() {
        val read = call("GET", "/lanes/route-nonexistent/record", readToken, null)

        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains(
            "\"code\":\"lane-record-not-found\"",
            "Product `route-nonexistent` has no lane record.",
            "version 0",
        )
    }

    @Test
    fun `refuses a brief larger than 32768 bytes`() {
        val largeBrief = "x".repeat(32769)
        val body = """{"brief":"$largeBrief","version":0}"""

        val write = call("PUT", "/lanes/route-large-brief/record", writeToken, body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"", "brief")
    }

    @Test
    fun `refuses a state larger than 32768 bytes`() {
        val largeState = "x".repeat(32769)
        val body = """{"state":"$largeState","version":0}"""

        val write = call("PUT", "/lanes/route-large-state/record", writeToken, body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"", "state")
    }

    @Test
    fun `refuses a brief with a secret pattern`() {
        val secretBrief = "My password is Bearer verylongsecrettoken1234"
        val body = """{"brief":"$secretBrief","version":0}"""

        val write = call("PUT", "/lanes/route-secret-brief/record", writeToken, body)
        val read = call("GET", "/lanes/route-secret-brief/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "token-shape")
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a state with a private key`() {
        val privateKeyState = "-----BEGIN RSA PRIVATE KEY-----"
        val body = """{"state":"$privateKeyState","version":0}"""

        val write = call("PUT", "/lanes/route-secret-state/record", writeToken, body)
        val read = call("GET", "/lanes/route-secret-state/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "private-key")
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a brief with a home directory path`() {
        val briefWithPath = "Check /home/user/.config/secret"
        val body = """{"brief":"$briefWithPath","version":0}"""

        val write = call("PUT", "/lanes/route-path-brief/record", writeToken, body)
        val read = call("GET", "/lanes/route-path-brief/record", readToken, null)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"", "private-path")
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses write without the write-lane-record scope`() {
        val body = """{"brief":"Authorized brief","version":0}"""

        val withoutToken = call("PUT", "/lanes/route-no-auth/record", null, body)
        val withoutScope = call("PUT", "/lanes/route-wrong-scope/record", wrongScopeToken, body)
        val withReadOnly = call("PUT", "/lanes/route-read-only/record", readToken, body)

        assertThat(withoutToken.statusCode()).isEqualTo(401)
        assertThat(withoutScope.statusCode()).isEqualTo(403)
        assertThat(withReadOnly.statusCode()).isEqualTo(403)
        listOf("route-no-auth", "route-wrong-scope", "route-read-only").forEach { product ->
            val read = call("GET", "/lanes/$product/record", readToken, null)
            assertThat(read.statusCode()).isEqualTo(404)
            assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
        }
    }

    @Test
    fun `refuses read without the read-lane-record scope`() {
        val writeBody = """{"brief":"Setup","version":0}"""
        call("PUT", "/lanes/route-read-auth/record", writeToken, writeBody)

        val withoutToken = call("GET", "/lanes/route-read-auth/record", null, null)
        val withoutScope = call("GET", "/lanes/route-read-auth/record", wrongScopeToken, null)
        val withWriteOnly = call("GET", "/lanes/route-read-auth/record", writeToken, null)

        assertThat(withoutToken.statusCode()).isEqualTo(401)
        assertThat(withoutScope.statusCode()).isEqualTo(403)
        assertThat(withWriteOnly.statusCode()).isEqualTo(403)
    }

    @Test
    fun `refuses an empty or missing body for a write and keeps the existing record`() {
        val body = """{"brief":"Initial","version":0}"""
        call("PUT", "/lanes/route-empty-write/record", writeToken, body)

        val emptyWrite = call("PUT", "/lanes/route-empty-write/record", writeToken, "")
        val nullWrite = call("PUT", "/lanes/route-empty-write/record", writeToken, null)
        val read = call("GET", "/lanes/route-empty-write/record", readToken, null)

        assertThat(emptyWrite.statusCode()).isEqualTo(400)
        assertThat(emptyWrite.body()).contains("\"code\":\"bad-request\"", "empty or missing", "brief or state with the field version")
        assertThat(nullWrite.statusCode()).isEqualTo(400)
        assertThat(nullWrite.body()).contains("\"code\":\"bad-request\"", "empty or missing", "brief or state with the field version")
        assertThat(read.body()).contains("\"brief\":\"Initial\"", "\"version\":1")
    }

    @Test
    fun `refuses a reused Idempotency-Key with other content and keeps the record`() {
        val key = UUID.randomUUID().toString()
        call("PUT", "/lanes/route-key-reused-content/record", writeToken, """{"brief":"First brief","version":0}""", key)

        val reused = call(
            "PUT",
            "/lanes/route-key-reused-content/record",
            writeToken,
            """{"brief":"Other brief","version":1}""",
            key,
        )
        val read = call("GET", "/lanes/route-key-reused-content/record", readToken, null)

        assertThat(reused.statusCode()).isEqualTo(400)
        assertThat(reused.body()).contains("\"code\":\"bad-request\"", "key reused")
        assertThat(read.body()).contains("\"brief\":\"First brief\"", "\"version\":1")
    }

    @Test
    fun `refuses a write with no Idempotency-Key header and keeps the record`() {
        call("PUT", "/lanes/route-missing-key/record", writeToken, """{"brief":"Initial","version":0}""")

        val noKey = call("PUT", "/lanes/route-missing-key/record", writeToken, """{"brief":"Other","version":1}""", null)
        val read = call("GET", "/lanes/route-missing-key/record", readToken, null)

        assertThat(noKey.statusCode()).isEqualTo(400)
        assertThat(noKey.body()).contains("\"code\":\"bad-request\"", "no Idempotency-Key header")
        assertThat(read.body()).contains("\"brief\":\"Initial\"", "\"version\":1")
    }

    @Test
    fun `refuses a write with an Idempotency-Key longer than 64 characters and keeps the record`() {
        call("PUT", "/lanes/route-long-key/record", writeToken, """{"brief":"Initial","version":0}""")

        val longKey = call(
            "PUT",
            "/lanes/route-long-key/record",
            writeToken,
            """{"brief":"Other","version":1}""",
            "k".repeat(65),
        )
        val read = call("GET", "/lanes/route-long-key/record", readToken, null)

        assertThat(longKey.statusCode()).isEqualTo(400)
        assertThat(longKey.body()).contains("\"code\":\"bad-request\"", "longer than 64 characters")
        assertThat(read.body()).contains("\"brief\":\"Initial\"", "\"version\":1")
    }

    @Test
    fun `refuses invalid JSON and stores nothing`() {
        val invalidJson = call("PUT", "/lanes/route-invalid-json/record", writeToken, "not json")

        assertThat(invalidJson.statusCode()).isEqualTo(400)
        assertThat(invalidJson.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-invalid-json/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a JSON array and stores nothing`() {
        val arrayJson = call("PUT", "/lanes/route-array-json/record", writeToken, """[{"brief":"test"}]""")

        assertThat(arrayJson.statusCode()).isEqualTo(400)
        assertThat(arrayJson.body()).contains("\"code\":\"bad-request\"")
        val read = call("GET", "/lanes/route-array-json/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a request with neither brief nor state and stores nothing`() {
        val emptyObject = call("PUT", "/lanes/route-empty-object/record", writeToken, "{}")

        assertThat(emptyObject.statusCode()).isEqualTo(400)
        assertThat(emptyObject.body()).contains("\"code\":\"bad-request\"", "brief", "state")
        val read = call("GET", "/lanes/route-empty-object/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a brief that is not a string and stores nothing`() {
        val numberBrief = call("PUT", "/lanes/route-number-brief/record", writeToken, """{"brief":123}""")

        assertThat(numberBrief.statusCode()).isEqualTo(400)
        assertThat(numberBrief.body()).contains(
            "\"code\":\"bad-request\"",
            "not a string",
            "Send brief as a JSON string, or omit the field.",
        )
        val read = call("GET", "/lanes/route-number-brief/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a state that is not a string and stores nothing`() {
        val objectState = call("PUT", "/lanes/route-object-state/record", writeToken, """{"state":{"nested":"object"}}""")

        assertThat(objectState.statusCode()).isEqualTo(400)
        assertThat(objectState.body()).contains(
            "\"code\":\"bad-request\"",
            "not a string",
            "Send state as a JSON string, or omit the field.",
        )
        val read = call("GET", "/lanes/route-object-state/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses when brief is too large and state is valid, storing neither`() {
        val largeBrief = "x".repeat(32769)
        val body = """{"brief":"$largeBrief","state":"valid","version":0}"""
        val write = call("PUT", "/lanes/route-large-then-valid/record", writeToken, body)

        assertThat(write.statusCode()).isEqualTo(413)
        assertThat(write.body()).contains("\"code\":\"text-too-large\"")
        val read = call("GET", "/lanes/route-large-then-valid/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses when brief is valid but state has a secret, storing neither`() {
        val body = """{"brief":"valid brief","state":"-----BEGIN RSA PRIVATE KEY-----","version":0}"""
        val write = call("PUT", "/lanes/route-valid-then-secret/record", writeToken, body)

        assertThat(write.statusCode()).isEqualTo(400)
        assertThat(write.body()).contains("\"code\":\"text-refused\"")
        val read = call("GET", "/lanes/route-valid-then-secret/record", readToken, null)
        assertThat(read.statusCode()).isEqualTo(404)
        assertThat(read.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses an empty brief and an empty state and stores nothing`() {
        val emptyBrief = call("PUT", "/lanes/route-empty-brief/record", writeToken, """{"brief":"","version":0}""")
        val emptyState = call("PUT", "/lanes/route-empty-state/record", writeToken, """{"state":"","version":0}""")

        assertThat(emptyBrief.statusCode()).isEqualTo(400)
        assertThat(emptyBrief.body()).contains("\"code\":\"bad-request\"", "The brief is empty.")
        assertThat(emptyState.statusCode()).isEqualTo(400)
        assertThat(emptyState.body()).contains("\"code\":\"bad-request\"", "The state is empty.")
        val readBrief = call("GET", "/lanes/route-empty-brief/record", readToken, null)
        val readState = call("GET", "/lanes/route-empty-state/record", readToken, null)
        assertThat(readBrief.statusCode()).isEqualTo(404)
        assertThat(readBrief.body()).contains("\"code\":\"lane-record-not-found\"")
        assertThat(readState.statusCode()).isEqualTo(404)
        assertThat(readState.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a brief and a state with a NUL character and stores nothing`() {
        val briefWrite = call("PUT", "/lanes/route-nul-brief/record", writeToken, """{"brief":"before\u0000after","version":0}""")
        val stateWrite = call("PUT", "/lanes/route-nul-state/record", writeToken, """{"state":"before\u0000after","version":0}""")

        assertThat(briefWrite.statusCode()).isEqualTo(400)
        assertThat(briefWrite.body()).contains(
            "\"code\":\"bad-request\"",
            "The brief contains a NUL character that the database cannot store.",
            "Remove the NUL character from the brief and retry.",
        )
        assertThat(stateWrite.statusCode()).isEqualTo(400)
        assertThat(stateWrite.body()).contains(
            "\"code\":\"bad-request\"",
            "The state contains a NUL character that the database cannot store.",
            "Remove the NUL character from the state and retry.",
        )
        val briefRead = call("GET", "/lanes/route-nul-brief/record", readToken, null)
        val stateRead = call("GET", "/lanes/route-nul-state/record", readToken, null)
        assertThat(briefRead.statusCode()).isEqualTo(404)
        assertThat(briefRead.body()).contains("\"code\":\"lane-record-not-found\"")
        assertThat(stateRead.statusCode()).isEqualTo(404)
        assertThat(stateRead.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a write and a read when the token holds no kore_product claim`() {
        val read = tokenWithClaim("no-claim-read", "read-lane-record", ProductClaim.Missing)
        val write = tokenWithClaim("no-claim-write", "write-lane-record", ProductClaim.Missing)
        val ownerRead = tokenWithProduct("read-lane-record", "route-no-claim")

        val writeResponse = call("PUT", "/lanes/route-no-claim/record", write, """{"brief":"No claim brief","version":0}""")
        val readResponse = call("GET", "/lanes/route-no-claim/record", read, null)
        val stored = call("GET", "/lanes/route-no-claim/record", ownerRead, null)

        assertThat(writeResponse.statusCode()).isEqualTo(403)
        assertThat(writeResponse.body()).contains("\"code\":\"forbidden\"", "no `kore_product` claim")
        assertThat(readResponse.statusCode()).isEqualTo(403)
        assertThat(readResponse.body()).contains("\"code\":\"forbidden\"", "no `kore_product` claim")
        assertThat(stored.statusCode()).isEqualTo(404)
        assertThat(stored.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a write and a read of the lane of a different product`() {
        val otherWrite = tokenWithProduct("write-lane-record", "route-other-product")
        val otherRead = tokenWithProduct("read-lane-record", "route-other-product")
        val ownerRead = tokenWithProduct("read-lane-record", "route-owner-product")

        val write = call("PUT", "/lanes/route-owner-product/record", otherWrite, """{"brief":"Other product brief","version":0}""")
        val read = call("GET", "/lanes/route-owner-product/record", otherRead, null)
        val ownerLook = call("GET", "/lanes/route-owner-product/record", ownerRead, null)

        assertThat(write.statusCode()).isEqualTo(403)
        assertThat(write.body()).contains(
            "\"code\":\"forbidden\"",
            "`route-other-product`",
            "`route-owner-product`",
            "kore_product",
        )
        assertThat(read.statusCode()).isEqualTo(403)
        assertThat(read.body()).contains(
            "\"code\":\"forbidden\"",
            "`route-other-product`",
            "`route-owner-product`",
            "kore_product",
        )
        assertThat(ownerLook.statusCode()).isEqualTo(404)
        assertThat(ownerLook.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a write and a read when the kore_product claim is not one string`() {
        val read = tokenWithClaim("not-one-string-read", "read-lane-record", ProductClaim.NotOneString)
        val write = tokenWithClaim("not-one-string-write", "write-lane-record", ProductClaim.NotOneString)
        val ownerRead = tokenWithProduct("read-lane-record", "route-not-one-string")

        val writeResponse = call("PUT", "/lanes/route-not-one-string/record", write, """{"brief":"Not one string brief","version":0}""")
        val readResponse = call("GET", "/lanes/route-not-one-string/record", read, null)
        val stored = call("GET", "/lanes/route-not-one-string/record", ownerRead, null)

        assertThat(writeResponse.statusCode()).isEqualTo(403)
        assertThat(writeResponse.body()).contains("\"code\":\"forbidden\"", "not one string", "kore_product")
        assertThat(readResponse.statusCode()).isEqualTo(403)
        assertThat(readResponse.body()).contains("\"code\":\"forbidden\"", "not one string", "kore_product")
        assertThat(stored.statusCode()).isEqualTo(404)
        assertThat(stored.body()).contains("\"code\":\"lane-record-not-found\"")
    }

    @Test
    fun `refuses a token that holds the product claim and lacks the scope`() {
        val read = tokenWithClaim("claim-without-read-scope", "some-other-scope", ProductClaim.One("route-claim-scope"))
        val write = tokenWithClaim("claim-without-write-scope", "some-other-scope", ProductClaim.One("route-claim-scope"))

        val writeResponse = call("PUT", "/lanes/route-claim-scope/record", write, """{"brief":"No scope brief","version":0}""")
        val readResponse = call("GET", "/lanes/route-claim-scope/record", read, null)

        assertThat(writeResponse.statusCode()).isEqualTo(403)
        assertThat(writeResponse.body()).contains("\"code\":\"forbidden\"", "`write-lane-record`").doesNotContain("kore_product")
        assertThat(readResponse.statusCode()).isEqualTo(403)
        assertThat(readResponse.body()).contains("\"code\":\"forbidden\"", "`read-lane-record`").doesNotContain("kore_product")
    }

    private fun tokenWithProduct(scope: String, product: String): String =
        tokenWithClaim("$scope-for-$product", scope, ProductClaim.One(product))

    private fun tokenWithClaim(token: String, scope: String, productClaim: ProductClaim): String {
        authorizer.grant(token, "caller", setOf(scope), productClaim)
        return token
    }

    private fun roleTokenFor(token: String?, path: String): String? {
        val product = Regex("^/lanes/([^/]+)/record$").find(path)?.groupValues?.get(1) ?: return token
        return when (token) {
            readToken -> tokenWithProduct("read-lane-record", product)
            writeToken -> tokenWithProduct("write-lane-record", product)
            wrongScopeToken -> tokenWithProduct("some-other-scope", product)
            else -> token
        }
    }

    private fun call(
        method: String,
        path: String,
        token: String?,
        body: String?,
        key: String? = if (method == "PUT") UUID.randomUUID().toString() else null,
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        roleTokenFor(token, path)?.let { builder.header("Authorization", "Bearer $it") }
        if (key != null) builder.header("Idempotency-Key", key)
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            val database = LaneRecordsDatabase.migratedDatabase()
            registry.add("spring.datasource.url") { database.url }
            registry.add("spring.datasource.username") { database.username }
            registry.add("spring.datasource.password") { database.password }
        }
    }
}
