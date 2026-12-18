package dev.kore.flagger.support

import dev.kore.flagger.persistence.migrate
import org.postgresql.ds.PGSimpleDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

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
}
