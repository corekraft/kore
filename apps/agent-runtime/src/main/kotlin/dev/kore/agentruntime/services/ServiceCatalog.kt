package dev.kore.agentruntime.services

data class CatalogService(
    val name: String,
    val image: String,
    val cpuMillis: Int,
    val memoryMiB: Int,
    val readinessCommand: List<String>,
    val environment: Map<String, String>,
    val arguments: List<String>,
    val dataMountPath: String,
    val dataSizeLimit: String,
    val agentEnvironment: Map<String, String>,
)

private const val POSTGRESQL_JDBC_SCHEME = "jdbc:postgresql"

class ServiceCatalog(imageRepository: String) {
    private val postgresql = CatalogService(
        name = "postgresql",
        image = "$imageRepository/postgresql:17.4" +
            "@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9",
        cpuMillis = 1000,
        memoryMiB = 512,
        readinessCommand = listOf("pg_isready", "-h", "localhost"),
        environment = mapOf(
            "POSTGRES_HOST_AUTH_METHOD" to "trust",
            "POSTGRES_USER" to "agent",
            "POSTGRES_DB" to "agent",
            "PGDATA" to "/var/lib/postgresql/data/pgdata",
        ),
        arguments = listOf("-c", "listen_addresses=localhost"),
        dataMountPath = "/var/lib/postgresql/data",
        dataSizeLimit = "1Gi",
        agentEnvironment = mapOf(
            "KORE_POSTGRESQL_URL" to "$POSTGRESQL_JDBC_SCHEME://localhost:5432/agent",
            "KORE_POSTGRESQL_USER" to "agent",
        ),
    )

    private val services = listOf(postgresql).associateBy { it.name }

    val names: Set<String> = services.keys

    fun find(name: String): CatalogService? = services[name]
}
