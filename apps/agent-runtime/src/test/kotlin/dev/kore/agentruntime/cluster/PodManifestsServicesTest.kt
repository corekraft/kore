package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PodManifestsServicesTest {
    private val settings =
        AgentRuntimeSettings(
            sizes =
                AgentRuntimeSettings.Sizes(
                    standard = AgentRuntimeSettings.Dimensions(2, 2),
                    live = AgentRuntimeSettings.Dimensions(4, 6),
                ),
            warmPool = 2,
            quotas = mapOf("factory" to 8),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(2, 24),
            links =
                AgentRuntimeSettings.Links(
                    telemetryBase = "https://telemetry.example",
                    transcriptBase = "https://transcripts.example",
                ),
            kubernetes =
                AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
            pod =
                AgentRuntimeSettings.Pod(
                    namespace = "agent-sandboxes",
                    runtimeClassName = "kata",
                    image = "registry.example/agent-sandbox:1",
                ),
            serviceImageRepository = "registry.example/services",
        )

    private fun spec(vararg services: String) =
        SandboxSpec(
            id = "abc123",
            suborg = "factory",
            lane = "agent-runtime",
            product = "agent-runtime",
            idea = "run-each-agent-session-in-a-throwaway-sandbox",
            size = settings.sizes.live,
            services = services.toList(),
        )

    @Suppress("UNCHECKED_CAST")
    private fun podSpec(vararg services: String): Map<String, Any?> =
        PodManifests.forSandbox(spec(*services), settings).getValue("spec") as Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    private fun entries(parent: Map<String, Any?>, key: String): List<Map<String, Any?>> =
        parent[key] as List<Map<String, Any?>>? ?: emptyList()

    @Test
    fun `a spec with no service gives a manifest with no init container and no env`() {
        val podSpec = podSpec()

        assertFalse("initContainers" in podSpec)
        assertFalse("volumes" in podSpec)
        assertFalse("env" in entries(podSpec, "containers").single())
    }

    @Test
    fun `postgresql adds one init container with restartPolicy Always, a startup probe, the pinned digest and requests equal to limits`() {
        val service = entries(podSpec("postgresql"), "initContainers").single()

        val quantities = mapOf("cpu" to "1000m", "memory" to "512Mi")
        assertEquals("postgresql", service["name"])
        assertEquals("Always", service["restartPolicy"])
        assertEquals(
            "registry.example/services/postgresql:17.4" +
                "@sha256:3c0ba08ea353c9705a755c113e4ae395be76553e0ed68076e5410cb09b9d17d9",
            service["image"],
        )
        assertEquals(mapOf("requests" to quantities, "limits" to quantities), service["resources"])
        assertEquals(
            mapOf(
                "exec" to mapOf("command" to listOf("pg_isready", "-h", "localhost")),
                "periodSeconds" to 1,
                "failureThreshold" to 60,
            ),
            service["startupProbe"],
        )
        assertEquals(listOf("-c", "listen_addresses=localhost"), service["args"])
        assertEquals(
            listOf(
                mapOf("name" to "POSTGRES_HOST_AUTH_METHOD", "value" to "trust"),
                mapOf("name" to "POSTGRES_USER", "value" to "agent"),
                mapOf("name" to "POSTGRES_DB", "value" to "agent"),
                mapOf("name" to "PGDATA", "value" to "/var/lib/postgresql/data/pgdata"),
            ),
            service["env"],
        )
    }

    @Test
    fun `the agent container gets the variables of the catalog`() {
        val agent = entries(podSpec("postgresql"), "containers").single()

        assertEquals(
            listOf(
                mapOf("name" to "KORE_POSTGRESQL_URL", "value" to "jdbc:" + "postgresql://localhost:5432/agent"),
                mapOf("name" to "KORE_POSTGRESQL_USER", "value" to "agent"),
            ),
            agent["env"],
        )
    }

    @Test
    fun `the data volume of postgresql is an emptyDir and the manifest has no claim and no hostPath`() {
        val podSpec = podSpec("postgresql")

        assertEquals(
            listOf(mapOf("name" to "postgresql-data", "emptyDir" to mapOf("sizeLimit" to "1Gi"))),
            podSpec["volumes"],
        )
        assertEquals(
            listOf(mapOf("name" to "postgresql-data", "mountPath" to "/var/lib/postgresql/data")),
            entries(podSpec, "initContainers").single()["volumeMounts"],
        )
        assertFalse(podSpec.toString().contains("persistentVolumeClaim"))
        assertFalse(podSpec.toString().contains("hostPath"))
    }

    @Test
    fun `no container asks for privileged or adds a capability`() {
        val podSpec = podSpec("postgresql")

        val containers = entries(podSpec, "containers") + entries(podSpec, "initContainers")

        assertEquals(2, containers.size)
        containers.forEach { assertFalse("securityContext" in it, it.toString()) }
    }

    @Test
    fun `an unknown service is refused with the names of the services that exist`() {
        val error = assertThrows(IllegalArgumentException::class.java) { podSpec("mysql") }

        assertTrue(error.message!!.contains("mysql"), error.message)
        assertTrue(error.message!!.contains("Use postgresql"), error.message)
    }
}
