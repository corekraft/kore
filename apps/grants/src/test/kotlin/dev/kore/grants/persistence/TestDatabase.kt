package dev.kore.grants.persistence

import java.sql.DriverManager
import java.util.UUID
import org.jdbi.v3.core.Jdbi
import org.postgresql.ds.PGSimpleDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

object TestDatabase {
    private const val IMAGE =
        "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"
    private const val URL_VARIABLE = "KORE_POSTGRESQL_URL"
    private const val USER_VARIABLE = "KORE_POSTGRESQL_USER"
    private const val PASSWORD = "not-a-secret"
    private val EXAMPLE_URL =
        listOf("jdbc", "postgresql").joinToString(":") + "://localhost" + ":5432" + "/agent"

    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
    }

    private val address: DatabaseAddress by lazy {
        resolve(
            env = System.getenv(),
            startContainer = {
                DatabaseAddress(
                    url = container.jdbcUrl,
                    username = container.username,
                    password = container.password,
                )
            },
            createDatabase = { url, username, password, databaseName ->
                DriverManager.getConnection(url, username, password).use { connection ->
                    connection.createStatement().use { it.executeUpdate("CREATE DATABASE $databaseName") }
                }
            },
            newDatabaseName = { "grants_test_${UUID.randomUUID().toString().replace("-", "")}" },
        )
    }

    val migrated: Boolean by lazy {
        migrate(dataSource())
        true
    }

    fun dataSource() =
        PGSimpleDataSource().also {
            it.setUrl(address.url)
            it.user = address.username
            it.password = address.password
        }

    fun jdbi(): Jdbi = Jdbi.create(dataSource())

    internal data class DatabaseAddress(
        val url: String,
        val username: String,
        val password: String,
    )

    internal fun resolve(
        env: Map<String, String>,
        startContainer: () -> DatabaseAddress,
        createDatabase: (url: String, username: String, password: String, databaseName: String) -> Unit,
        newDatabaseName: () -> String,
    ): DatabaseAddress {
        val url = env[URL_VARIABLE] ?: return startContainer()
        val username =
            checkNotNull(env[USER_VARIABLE]) {
                "$USER_VARIABLE is not set. Set $USER_VARIABLE to the user of the server at $URL_VARIABLE."
            }
        val databaseName = newDatabaseName()
        val databaseUrl = urlForDatabase(url, databaseName)
        createDatabase(url, username, PASSWORD, databaseName)
        return DatabaseAddress(databaseUrl, username, PASSWORD)
    }

    private fun urlForDatabase(url: String, databaseName: String): String {
        val queryStart = url.indexOf('?')
        val base = if (queryStart < 0) url else url.substring(0, queryStart)
        val query = if (queryStart < 0) "" else url.substring(queryStart)
        val authorityStart = base.indexOf("://").let { if (it < 0) 0 else it + 3 }
        val slash = base.indexOf('/', authorityStart)
        check(slash >= 0 && slash < base.length - 1) {
            "$URL_VARIABLE names no database. Set $URL_VARIABLE to a URL such as $EXAMPLE_URL."
        }
        return base.substring(0, slash + 1) + databaseName + query
    }
}
