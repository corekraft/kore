package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditStore
import dev.kore.lanes.claims.Claim
import dev.kore.lanes.claims.ClaimFilter
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.claims.Role
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import java.util.UUID
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.reset
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class SlotsSeam {
    @Bean
    @Primary
    fun slotsFlags(): FlagSource = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" }

    @Bean
    @Primary
    fun slotsClaimStore(): ClaimStore = mock(ClaimStore::class.java)
}

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, SlotsSeam::class)
class SlotsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var audits: AuditStore

    @Autowired
    private lateinit var claimStore: ClaimStore

    @Autowired
    private lateinit var slotStore: SlotStore

    private val setWeightToken = listOf("slots", "set", "weight").joinToString("-")
    private val readToken = listOf("slots", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(setWeightToken, "caller", setOf("set-weight"))
        authorizer.grant(readToken, "caller", setOf("read"))
        reset(claimStore)
        given(claimStore.list(ClaimFilter(open = true))).willReturn(emptyList())
    }

    @Test
    fun `answers 204 to a total of 4 and then GET slots shows total 4 and the next version`() {
        val version = currentVersion()
        val put = put("/slots", setWeightToken, """{"total":4,"reason":"route sets four","version":$version}""")
        val get = get("/slots", readToken)

        assertThat(put.statusCode()).isEqualTo(204)
        assertThat(get.statusCode()).isEqualTo(200)
        assertThat(get.body()).contains("\"total\":4").contains("\"version\":${version + 1}")
    }

    @Test
    fun `answers 400 to a total of minus one`() {
        val response = put("/slots", setWeightToken, """{"total":-1,"reason":"bad total","version":${currentVersion()}}""")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `counts one open worker claim and not one open lane-lead claim in usedByWorkers`() {
        given(claimStore.list(ClaimFilter(open = true))).willReturn(
            listOf(
                claim("c-1", Role.WORKER),
                claim("c-2", Role.LANE_LEAD),
            ),
        )

        val response = get("/slots", readToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).contains("\"usedByWorkers\":1")
    }

    @Test
    fun `writes one audit entry with the caller, the value before, the value after and the reason`() {
        val before = slotStore.entries().lastOrNull { it.changed }?.total ?: 0L
        put("/slots", setWeightToken, """{"total":11,"reason":"route audit eleven","version":${currentVersion()}}""")

        val entries = audits.entries().filter { it.reason == "route audit eleven" }
        assertThat(entries).hasSize(1)
        val entry = entries.single()
        assertThat(entry.caller).isEqualTo("caller")
        assertThat(entry.subject).isEqualTo("slots")
        assertThat(entry.before).isEqualTo(before.toString())
        assertThat(entry.after).isEqualTo("11")
    }

    @Test
    fun `a repeat with the same key and content adds nothing and moves no version`() {
        val key = UUID.randomUUID().toString()
        val version = currentVersion()
        val body = """{"total":5,"reason":"route repeat five","version":$version}"""

        val first = put("/slots", setWeightToken, body, key)
        val entriesAfterFirst = slotStore.entries().size
        val repeat = put("/slots", setWeightToken, body, key)
        val get = get("/slots", readToken)

        assertThat(first.statusCode()).isEqualTo(204)
        assertThat(repeat.statusCode()).isEqualTo(204)
        assertThat(slotStore.entries()).hasSize(entriesAfterFirst)
        assertThat(audits.entries().filter { it.reason == "route repeat five" }).hasSize(1)
        assertThat(get.body()).contains("\"version\":${version + 1}")
    }

    @Test
    fun `answers 409 with version-stale to a new key with an old version and writes no audit entry`() {
        val version = currentVersion()
        put("/slots", setWeightToken, """{"total":4,"reason":"route first","version":$version}""")
        put("/slots", setWeightToken, """{"total":7,"reason":"route second","version":${version + 1}""")

        val late = put("/slots", setWeightToken, """{"total":9,"reason":"route late","version":$version}""")

        assertThat(late.statusCode()).isEqualTo(409)
        assertThat(late.body()).contains("\"code\":\"version-stale\"")
        assertThat(audits.entries().none { it.reason == "route late" }).isTrue()
    }

    private fun currentVersion(): Long = slotStore.entries().count { it.changed }.toLong()

    private fun claim(key: String, role: Role) =
        Claim(
            key = key,
            leaf = 1,
            sandbox = "sbx-1",
            role = role,
            startedAt = Instant.EPOCH,
            endedAt = null,
            endReason = null,
        )

    private fun put(
        path: String,
        authorization: String?,
        body: String,
        key: String? = UUID.randomUUID().toString(),
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .PUT(HttpRequest.BodyPublishers.ofString(body))
        if (authorization != null) builder.header("Authorization", "Bearer $authorization")
        if (key != null) builder.header("Idempotency-Key", key)
        return send(builder.build())
    }

    private fun get(path: String, authorization: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Authorization", "Bearer $authorization")
            .GET()
            .build()
        return send(request)
    }

    private fun send(request: HttpRequest): HttpResponse<String> =
        HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
}
