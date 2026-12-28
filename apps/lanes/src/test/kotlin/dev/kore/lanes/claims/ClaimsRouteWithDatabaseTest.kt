package dev.kore.lanes.claims

import dev.kore.lanes.migration.MigrationSettings
import dev.kore.lanes.migration.POSTGRES_JDBC_SCHEME
import dev.kore.lanes.migration.migrate
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.sql.DriverManager
import java.util.concurrent.atomic.AtomicInteger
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
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class)
class ClaimsRouteWithDatabaseTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers 201 to the first call and 200 with the same key to a repeat using real database`() {
        val body = createBody(leaf = 1, sandbox = "test-sandbox-1", role = "worker")
        val key = "test-key-1"

        val first = call("POST", "/claims", makeClaimToken, body, key)
        val repeat = call("POST", "/claims", makeClaimToken, body, key)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(first.body()).contains("\"role\":\"worker\"")
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())

        verifyClaimInDatabase()
    }

    private fun verifyClaimInDatabase() {
        DriverManager.getConnection(databaseUrl, container.username, container.password).use { connection ->
            connection.createStatement().use { statement ->
                val result = statement.executeQuery("SELECT leaf, sandbox, role FROM claims WHERE kind = 'open'")
                assertThat(result.next()).isTrue()
                assertThat(result.getInt("leaf")).isEqualTo(1)
                assertThat(result.getString("sandbox")).isEqualTo("test-sandbox-1")
                assertThat(result.getString("role")).isEqualTo("worker")
            }
        }
    }

    private fun createBody(leaf: Int, sandbox: String, role: String) =
        """{"leaf":$leaf,"sandbox":"$sandbox","role":"$role"}"""

    private fun call(
        method: String,
        path: String,
        token: String?,
        body: String,
        idempotencyKey: String?,
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        if (idempotencyKey != null) builder.header("Idempotency-Key", idempotencyKey)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }

    companion object {
        private const val IMAGE =
            "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"

        private val container: PostgreSQLContainer by lazy {
            PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
        }

        private val counter = AtomicInteger()

        private lateinit var databaseUrl: String

        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            val databaseName = "lanes_${counter.incrementAndGet()}"
            val host = "${container.host}:${container.firstMappedPort}"
            DriverManager.getConnection(
                    "$POSTGRES_JDBC_SCHEME://$host/${container.databaseName}",
                    container.username,
                    container.password,
                )
                .use { connection ->
                    connection.createStatement().use { it.executeUpdate("CREATE DATABASE $databaseName") }
                }
            databaseUrl = "$POSTGRES_JDBC_SCHEME://$host/$databaseName"

            verifySchemaMigrationsTableBeforeAndAfter()

            registry.add("spring.datasource.url") { databaseUrl }
            registry.add("spring.datasource.username") { container.username }
            registry.add("spring.datasource.password") { container.password }
        }

        private fun verifySchemaMigrationsTableBeforeAndAfter() {
            migrate(MigrationSettings(databaseUrl, container.username, container.password))

            val schemaRowsBefore =
                DriverManager.getConnection(databaseUrl, container.username, container.password)
                    .use { connection ->
                        connection.createStatement().use { statement ->
                            val result = statement.executeQuery("SELECT COUNT(*) as count FROM schema_migrations")
                            result.next()
                            result.getInt("count")
                        }
                    }
            assertThat(schemaRowsBefore).isGreaterThan(0)

            migrate(MigrationSettings(databaseUrl, container.username, container.password))

            val schemaMigrationsAfter =
                DriverManager.getConnection(databaseUrl, container.username, container.password)
                    .use { connection ->
                        connection.createStatement().use { statement ->
                            val result = statement.executeQuery("SELECT COUNT(*) as count FROM schema_migrations")
                            result.next()
                            result.getInt("count")
                        }
                    }
            assertThat(schemaMigrationsAfter).isEqualTo(schemaRowsBefore)
        }
    }
}
