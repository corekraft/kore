package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class KubernetesSandboxClusterTest {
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
            pod =
                AgentRuntimeSettings.Pod(
                    namespace = "agent-sandboxes",
                    runtimeClassName = "kata",
                    image = "registry.example/agent-sandbox:1",
                ),
        )

    private val spec =
        SandboxSpec(
            id = "abc123",
            suborg = "factory",
            lane = "agent-runtime",
            product = "agent-runtime",
            idea = "run-each-agent-session-in-a-throwaway-sandbox",
            size = settings.sizes.live,
        )

    private val startedAt = Instant.parse("2026-12-21T08:00:00Z")

    @Suppress("UNCHECKED_CAST")
    private fun child(map: Map<String, Any?>, key: String): Map<String, Any?> = map.getValue(key) as Map<String, Any?>

    @Test
    fun `create posts the manifest of PodManifests to the pods path of the namespace`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)

        val record = cluster.create(spec, "session-1", startedAt)

        val call = api.calls.single()
        assertEquals("POST", call.verb)
        assertEquals("/api/v1/namespaces/agent-sandboxes/pods", call.path)
        val body = call.body!!
        val expected = PodManifests.forSandbox(spec, settings)
        assertEquals(expected.getValue("spec"), body.getValue("spec"))
        val metadata = child(body, "metadata")
        val expectedMetadata = child(expected, "metadata")
        assertEquals(expectedMetadata.getValue("name"), metadata.getValue("name"))
        assertEquals(expectedMetadata.getValue("labels"), metadata.getValue("labels"))
        val annotations = child(metadata, "annotations")
        assertEquals("HELD", annotations["kore.dev/state"])
        assertEquals("2026-12-21T08:00:00Z", annotations["kore.dev/started-at"])
        assertEquals("2026-12-21T08:00:00Z", annotations["kore.dev/last-active-at"])
        assertEquals(SandboxState.HELD, record.state)
        assertEquals("session-1", record.holder)
        api.answers["GET /api/v1/namespaces/agent-sandboxes/pods/agent-sandbox-abc123"] = body
        assertEquals(record, cluster.find("abc123"))
    }

    @Test
    fun `find of an unknown id gives null when the API answers 404`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)

        assertNull(cluster.find("missing"))

        assertEquals(
            listOf(ApiCall("GET", "/api/v1/namespaces/agent-sandboxes/pods/agent-sandbox-missing", null)),
            api.calls,
        )
    }

    @Test
    fun `delete deletes the pod named agent-sandbox-id`() {
        val api = RecordingKubernetesApi()
        api.answers["DELETE /api/v1/namespaces/agent-sandboxes/pods/agent-sandbox-abc123"] = emptyMap()
        val cluster = KubernetesSandboxCluster(api, settings)

        cluster.delete("abc123")

        assertEquals(
            listOf(ApiCall("DELETE", "/api/v1/namespaces/agent-sandboxes/pods/agent-sandbox-abc123", null)),
            api.calls,
        )
    }
}
