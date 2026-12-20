package dev.kore.grants.persistence

import org.jdbi.v3.core.Jdbi
import org.postgresql.ds.PGSimpleDataSource
import org.testcontainers.postgresql.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName

object TestDatabase {
    private const val IMAGE =
        "ghcr.io/cloudnative-pg/postgresql:17.4@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9"

    private val container: PostgreSQLContainer by lazy {
        PostgreSQLContainer(DockerImageName.parse(IMAGE).asCompatibleSubstituteFor("postgres")).apply { start() }
    }

    val migrated: Boolean by lazy {
        migrate(dataSource())
        true
    }

    fun dataSource() =
        PGSimpleDataSource().also {
            it.setUrl(container.jdbcUrl)
            it.user = container.username
            it.password = container.password
        }

    fun jdbi(): Jdbi = Jdbi.create(dataSource())
}
