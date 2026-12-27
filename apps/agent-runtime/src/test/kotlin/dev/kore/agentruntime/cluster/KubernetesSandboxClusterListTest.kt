package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KubernetesSandboxClusterListTest {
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
        )

    private val held =
        SandboxSpec(
            id = "abc123",
            suborg = "factory",
            lane = "agent-runtime",
            product = "agent-runtime",
            idea = "run-each-agent-session-in-a-throwaway-sandbox",
            size = settings.sizes.live,
        )

    private val warm = held.copy(id = "def456", size = settings.sizes.standard)

    private val startedAt = Instant.parse("2026-12-21T08:00:00Z")

    private val podsPath = "/api/v1/namespaces/agent-sandboxes/pods"
    private val podPath = "$podsPath/agent-sandbox-abc123"
    private val listPath = "$podsPath?labelSelector=kore.dev%2Fsuborg%3Dfactory"

    @Suppress("UNCHECKED_CAST")
    private fun child(map: Map<String, Any?>, key: String): Map<String, Any?> = map.getValue(key) as Map<String, Any?>

    private fun podOf(spec: SandboxSpec, holder: String?): Map<String, Any?> {
        val api = RecordingKubernetesApi()
        KubernetesSandboxCluster(api, settings).create(spec, holder, startedAt)
        return api.calls.single().body!!
    }

    private fun withAnnotations(pod: Map<String, Any?>, changes: Map<String, String?>): Map<String, Any?> {
        val metadata = child(pod, "metadata")
        val annotations = (child(metadata, "annotations") + changes).filterValues { it != null }
        return pod + ("metadata" to (metadata + ("annotations" to annotations)))
    }

    private fun podList(vararg pods: Map<String, Any?>): Map<String, Any?> = mapOf("items" to pods.toList())

    @Test
    fun `setState patches the annotations kore dev state and kore dev holder of the pod`() {
        val api = RecordingKubernetesApi()
        val patched = withAnnotations(podOf(held, "session-1"), mapOf("kore.dev/state" to "ARCHIVING", "kore.dev/holder" to "session-2"))
        api.answers["PATCH $podPath"] = patched

        val record = KubernetesSandboxCluster(api, settings).setState("abc123", SandboxState.ARCHIVING, "session-2")

        val expectedBody =
            mapOf(
                "metadata" to
                    mapOf("annotations" to mapOf("kore.dev/state" to "ARCHIVING", "kore.dev/holder" to "session-2")),
            )
        assertEquals(listOf(ApiCall("PATCH", podPath, expectedBody)), api.calls)
        assertEquals(SandboxState.ARCHIVING, record.state)
        assertEquals("session-2", record.holder)
        assertEquals(held, record.spec)
    }

    @Test
    fun `setState with a null holder removes the annotation kore dev holder`() {
        val api = RecordingKubernetesApi()
        val patched = withAnnotations(podOf(held, "session-1"), mapOf("kore.dev/state" to "WARM", "kore.dev/holder" to null))
        api.answers["PATCH $podPath"] = patched
        val cluster = KubernetesSandboxCluster(api, settings)

        val first = cluster.setState("abc123", SandboxState.WARM, null)
        val second = cluster.setState("abc123", SandboxState.WARM, null)

        val annotations = child(child(api.calls.first().body!!, "metadata"), "annotations")
        assertTrue(annotations.containsKey("kore.dev/holder"))
        assertEquals(null, annotations["kore.dev/holder"])
        assertEquals(api.calls[0], api.calls[1])
        assertEquals(first, second)
        assertEquals(null, first.holder)
        assertEquals(SandboxState.WARM, first.state)
    }

    @Test
    fun `setState of an unknown pod throws SandboxNotFound when the API answers 404`() {
        val api = RecordingKubernetesApi()

        val error =
            assertThrows(SandboxNotFound::class.java) {
                KubernetesSandboxCluster(api, settings).setState("abc123", SandboxState.HELD, "session-1")
            }

        assertTrue(error.message!!.contains("abc123"), error.message)
        assertEquals(listOf("PATCH"), api.calls.map { it.verb })
    }

    @Test
    fun `list gets the pods of the namespace with the label selector kore dev suborg equal to the suborg and maps each pod to a record`() {
        val api = RecordingKubernetesApi()
        api.answers["GET $listPath"] = podList(podOf(held, "session-1"), podOf(warm, null))

        val records = KubernetesSandboxCluster(api, settings).list("factory")

        assertEquals(listOf(ApiCall("GET", listPath, null)), api.calls)
        assertEquals(
            listOf(
                SandboxRecord(held, SandboxState.HELD, "session-1", startedAt, startedAt),
                SandboxRecord(warm, SandboxState.WARM, null, startedAt, startedAt),
            ),
            records,
        )
    }

    @Test
    fun `list of a suborg with no pod gives an empty list`() {
        val api = RecordingKubernetesApi()
        api.answers["GET $listPath"] = podList()

        val records = KubernetesSandboxCluster(api, settings).list("factory")

        assertTrue(records.isEmpty())
        assertFalse(api.calls.isEmpty())
    }

    @Test
    fun `list of a pod with a bad kore dev state value fails with a message that names the pod and the annotation and says to fix the value`() {
        val api = RecordingKubernetesApi()
        val bad = withAnnotations(podOf(held, "session-1"), mapOf("kore.dev/state" to "SLEEPING"))
        api.answers["GET $listPath"] = podList(podOf(warm, null), bad)

        val message =
            assertThrows(IllegalStateException::class.java) { KubernetesSandboxCluster(api, settings).list("factory") }
                .message!!

        assertTrue(message.contains("agent-sandbox-abc123"), message)
        assertTrue(message.contains("kore.dev/state"), message)
        assertTrue(message.contains("Fix the value"), message)
    }
}
