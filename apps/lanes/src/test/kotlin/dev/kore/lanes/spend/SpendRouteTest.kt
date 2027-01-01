package dev.kore.lanes.spend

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
@Import(FakeAuthorizerSeam::class, SpendFlagOnSeam::class)
class SpendRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: SpendStore

    private val requestToken = listOf("spend", "request").joinToString("-")
    private val spendToken = listOf("spend", "record").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(requestToken, "caller", setOf("write-request-state"))
        authorizer.grant(spendToken, "caller", setOf("record-spend"))
    }

    @Test
    fun `records a spend of 250 cents in USD and answers 201`() {
        createRequest("spend-create")

        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-create-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-1"}""",
            )

        val rows = rowsOf("spend-create-1")
        assertThat(response.statusCode()).isEqualTo(201)
        assertThat(response.body()).contains(
            "\"request\":\"spend-create-1\"",
            "\"leaf\":11",
            "\"kind\":\"sandbox\"",
            "\"amountCents\":250",
            "\"currency\":\"USD\"",
            "\"source\":\"sandbox run\"",
            "\"entryId\":\"entry-1\"",
            "\"at\":",
        )
        assertThat(rows).hasSize(1)
        assertThat(rows.single().amountCents).isEqualTo(250L)
        assertThat(rows.single().currency).isEqualTo("USD")
    }

    @Test
    fun `refuses a fractional amount and a lower-case currency with 400 and writes no row`() {
        createRequest("spend-bad")
        val before = store.all().size

        val fractional =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-bad-1","leaf":11,"kind":"sandbox","amountCents":2.5,"currency":"USD","source":"sandbox run","entryId":"entry-fractional"}""",
            )
        val lowerCase =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-bad-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"usd","source":"sandbox run","entryId":"entry-lower"}""",
            )

        assertThat(fractional.statusCode()).isEqualTo(400)
        assertThat(fractional.body()).contains("\"code\":\"bad-request\"")
        assertThat(lowerCase.statusCode()).isEqualTo(400)
        assertThat(lowerCase.body()).contains("\"code\":\"bad-request\"")
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-bad-1")).isEmpty()
    }

    @Test
    fun `answers 404 with the code request-not-found for an unknown request and writes no row`() {
        val before = store.all().size

        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-missing-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-missing"}""",
            )

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(response.body()).contains("\"code\":\"request-not-found\"")
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-missing-1")).isEmpty()
    }

    @Test
    fun `keeps one row and answers 200 for the same entryId and the same body twice`() {
        createRequest("spend-repeat")
        val body =
            """{"request":"spend-repeat-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-repeat"}"""

        val first = call("POST", "/spend", spendToken, body)
        val repeat = call("POST", "/spend", spendToken, body)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(rowsOf("spend-repeat-1")).hasSize(1)
    }

    @Test
    fun `answers 409 with the code entry-conflict for the same entryId and another amount and writes no row`() {
        createRequest("spend-conflict")
        val firstBody =
            """{"request":"spend-conflict-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-conflict"}"""
        val otherBody =
            """{"request":"spend-conflict-1","leaf":11,"kind":"sandbox","amountCents":300,"currency":"USD","source":"sandbox run","entryId":"entry-conflict"}"""

        val first = call("POST", "/spend", spendToken, firstBody)
        val conflict = call("POST", "/spend", spendToken, otherBody)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(conflict.statusCode()).isEqualTo(409)
        assertThat(conflict.body()).contains("\"code\":\"entry-conflict\"")
        val rows = rowsOf("spend-conflict-1")
        assertThat(rows).hasSize(1)
        assertThat(rows.single().amountCents).isEqualTo(250L)
    }

    @Test
    fun `refuses a source with a joined token with 400 and writes no row`() {
        createRequest("spend-token")
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")
        val before = store.all().size

        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-token-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"run with $token","entryId":"entry-token"}""",
            )

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(response.body()).doesNotContain(token)
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-token-1")).isEmpty()
    }

    @Test
    fun `refuses an entryId with a joined token with 400 and writes no row`() {
        createRequest("spend-token-id")
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")
        val before = store.all().size

        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-token-id-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"$token"}""",
            )

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(response.body()).contains("entryId")
        assertThat(response.body()).doesNotContain(token)
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-token-id-1")).isEmpty()
    }

    @Test
    fun `refuses a call with no entryId with 400, names the field entryId and writes no row`() {
        createRequest("spend-no-id")
        val before = store.all().size

        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"spend-no-id-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run"}""",
            )

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(response.body()).contains("entryId")
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-no-id-1")).isEmpty()
    }

    @Test
    fun `answers 401 without a token and 403 without the record-spend scope, and writes no row`() {
        createRequest("spend-auth")
        val body =
            """{"request":"spend-auth-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-auth"}"""
        val before = store.all().size

        val anonymous = call("POST", "/spend", null, body)
        val wrongScope = call("POST", "/spend", requestToken, body)

        assertThat(anonymous.statusCode()).isEqualTo(401)
        assertThat(wrongScope.statusCode()).isEqualTo(403)
        assertThat(store.all()).hasSize(before)
        assertThat(rowsOf("spend-auth-1")).isEmpty()
    }

    private fun createRequest(product: String) {
        val response =
            call(
                "POST",
                "/requests",
                requestToken,
                """{"title":"An idea","product":"$product","sourceLink":"https://example.test/$product/1"}""",
            )
        assertThat(response.statusCode()).isEqualTo(201)
    }

    private fun rowsOf(request: String): List<SpendRecord> = store.all().filter { it.request == request }

    private fun draft(request: String, entryId: String) =
        RecordSpendDraft(
            request = request,
            leaf = 11,
            kind = "sandbox",
            amountCents = 250L,
            currency = "USD",
            source = "sandbox run",
            entryId = entryId,
        )

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
