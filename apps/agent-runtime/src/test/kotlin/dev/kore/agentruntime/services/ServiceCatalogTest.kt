package dev.kore.agentruntime.services

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ServiceCatalogTest {
    private val catalog = ServiceCatalog("ghcr.io/cloudnative-pg")

    private fun postgresql(catalog: ServiceCatalog = this.catalog): CatalogService = checkNotNull(catalog.find("postgresql")) {
        "The catalog has no entry `postgresql`. Add it to ServiceCatalog."
    }

    @Test
    fun `the catalog holds postgresql with a pinned digest, a memory limit, a cpu limit and a readiness command`() {
        val service = postgresql()

        assertEquals("postgresql", service.name)
        assertEquals(
            "ghcr.io/cloudnative-pg/postgresql:17.4" +
                "@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9",
            service.image,
        )
        assertEquals(512, service.memoryMiB)
        assertEquals(1000, service.cpuMillis)
        assertEquals(listOf("pg_isready", "-h", "localhost"), service.readinessCommand)
    }

    @Test
    fun `the agent variables of postgresql are KORE_POSTGRESQL_URL and KORE_POSTGRESQL_USER and no password`() {
        assertEquals(
            mapOf(
                "KORE_POSTGRESQL_URL" to "jdbc:" + "postgresql://localhost:5432/agent",
                "KORE_POSTGRESQL_USER" to "agent",
            ),
            postgresql().agentEnvironment,
        )
    }

    @Test
    fun `postgresql has the service variables, the listen argument, the mount path and the size limit`() {
        val service = postgresql()

        assertEquals(
            mapOf(
                "POSTGRES_HOST_AUTH_METHOD" to "trust",
                "POSTGRES_USER" to "agent",
                "POSTGRES_DB" to "agent",
                "PGDATA" to "/var/lib/postgresql/data/pgdata",
            ),
            service.environment,
        )
        assertEquals(listOf("-c", "listen_addresses=localhost"), service.arguments)
        assertEquals("/var/lib/postgresql/data", service.dataMountPath)
        assertEquals("1Gi", service.dataSizeLimit)
    }

    @Test
    fun `the image comes from the repository that the runtime is given, with the same name, tag and digest`() {
        val mirrored = postgresql(ServiceCatalog("registry.invalid/mirror"))

        assertEquals(
            "registry.invalid/mirror/postgresql:17.4" +
                "@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9",
            mirrored.image,
        )
    }

    @Test
    fun `an unknown name has no entry`() {
        assertNull(catalog.find("mysql"))
    }
}
