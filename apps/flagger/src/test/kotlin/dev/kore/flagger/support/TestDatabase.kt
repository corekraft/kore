package dev.kore.flagger.support

import dev.kore.flagger.persistence.migrate
import org.postgresql.ds.PGSimpleDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.security.SecureRandom
import java.sql.Connection

object TestDatabase {
    private const val IMAGE =
        "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"

    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
    }

    val url: String get() = container.jdbcUrl
    val username: String get() = container.username
    val password: String get() = container.password

    val migrated: Boolean by lazy {
        migrate(dataSource())
        true
    }

    fun dataSource() =
        PGSimpleDataSource().also {
            it.setUrl(url)
            it.user = username
            it.password = password
        }

    fun createRole(role: String, vararg grants: String): String {
        val rolePassword = randomPassword()
        dataSource().connection.use { conn ->
            conn.createStatement().use { st ->
                val exists = st.executeQuery("SELECT 1 FROM pg_roles WHERE rolname = '$role'").use { it.next() }
                if (!exists) st.execute("CREATE ROLE $role LOGIN")
                st.execute("ALTER ROLE $role WITH LOGIN PASSWORD '$rolePassword'")
                grants.forEach { st.execute(it) }
            }
        }
        return rolePassword
    }

    fun connectionAs(role: String, password: String): Connection =
        PGSimpleDataSource().also {
            it.setUrl(url)
            it.user = role
            it.password = password
        }.connection

    private fun randomPassword(): String {
        val alphabet = ('a'..'z') + ('A'..'Z') + ('0'..'9')
        val random = SecureRandom()
        return (1..32).map { alphabet[random.nextInt(alphabet.size)] }.joinToString("")
    }
}
