package dev.kore.lanes.claims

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
import org.springframework.jdbc.core.JdbcTemplate

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, ClaimsFlagOffSeam::class, ClaimsStoreSeam::class)
class ClaimsEndFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var testJdbc: JdbcTemplate

    private val endToken = listOf("claims", "write-request-state").joinToString("-")

    @BeforeEach
    fun resetTheClaimsAndGrantTheTokenOfEachTest() {
        authorizer.clear()
        authorizer.grant(endToken, "ender", setOf("write-request-state"))
        testJdbc.update("DELETE FROM claims")
        testJdbc.update(
            "INSERT INTO claims (kind, claim_key, leaf, generation, sandbox, role, request_id) " +
                "VALUES ('open', 'c-1', 1, 1, 'sbx-1', 'worker', 'req-1')",
        )
    }

    @Test
    fun `returns 404 and writes no end row while the lanes-claims flag is off`() {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/claims/c-1/end"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $endToken")
        val publisher = HttpRequest.BodyPublishers.ofString("""{"reason":"merged"}""")

        val response = HttpClient.newHttpClient()
            .send(builder.method("POST", publisher).build(), HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(testJdbc.queryForObject("SELECT count(*) FROM claims WHERE kind = 'end'", Int::class.java))
            .isEqualTo(0)
        assertThat(testJdbc.queryForObject("SELECT count(*) FROM claims WHERE kind = 'open'", Int::class.java))
            .isEqualTo(1)
    }
}
