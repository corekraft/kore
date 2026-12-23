package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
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

    private val podsPath = "/api/v1/namespaces/agent-sandboxes/pods"
    private val podPath = "$podsPath/agent-sandbox-abc123"

    @Suppress("UNCHECKED_CAST")
    private fun child(map: Map<String, Any?>, key: String): Map<String, Any?> = map.getValue(key) as Map<String, Any?>

    private fun createdPod(): Map<String, Any?> {
        val api = RecordingKubernetesApi()
        KubernetesSandboxCluster(api, settings).create(spec, "session-1", startedAt)
        return api.calls.single().body!!
    }

    private fun podWithAnnotation(key: String, value: String): Map<String, Any?> {
        val pod = createdPod()
        val metadata = child(pod, "metadata")
        val annotations = child(metadata, "annotations") + (key to value)
        return pod + ("metadata" to (metadata + ("annotations" to annotations)))
    }

    private fun findFailure(pod: Map<String, Any?>): IllegalStateException {
        val api = RecordingKubernetesApi()
        api.answers["GET $podPath"] = pod
        return assertThrows(IllegalStateException::class.java) { KubernetesSandboxCluster(api, settings).find("abc123") }
    }

    @Test
    fun `create posts the manifest of PodManifests to the pods path of the namespace`() {
        val api = RecordingKubernetesApi()

        KubernetesSandboxCluster(api, settings).create(spec, "session-1", startedAt)

        val call = api.calls.single()
        assertEquals("POST", call.verb)
        assertEquals(podsPath, call.path)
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
    }

    @Test
    fun `the mark for sign-in is kept on the pod`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        cluster.create(spec.copy(signIn = true), "session-1", startedAt)
        api.answers["GET $podPath"] = api.calls.single().body!!

        assertEquals(true, cluster.find("abc123")?.spec?.signIn)
    }

    @Test
    fun `find of a created pod gives the same record, with the annotations holder and size`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        val record = cluster.create(spec, "session-1", startedAt)
        api.answers["GET $podPath"] = api.calls.single().body!!

        assertEquals(record, cluster.find("abc123"))
        assertEquals(SandboxState.HELD, record.state)
        assertEquals("session-1", record.holder)
        assertEquals(settings.sizes.live, record.spec.size)
    }

    @Test
    fun `the cluster adapter reads back the size of a shape`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        cluster.create(spec.copy(size = SandboxSize("shape", 3, 5)), "session-1", startedAt)
        val pod = api.calls.single().body!!
        api.answers["GET $podPath"] = pod

        assertEquals(SandboxSize("shape", 3, 5), cluster.find("abc123")!!.spec.size)
        val annotations = child(child(pod, "metadata"), "annotations")
        assertEquals("shape", annotations["kore.dev/size"])
        assertEquals("3", annotations["kore.dev/vcpu"])
        assertEquals("5", annotations["kore.dev/memory-gib"])
    }

    @Test
    fun `a pod with a size name and no numbers is read with the size of that name`() {
        val pod = createdPod()
        val metadata = child(pod, "metadata")
        val annotations = child(metadata, "annotations") - "kore.dev/vcpu" - "kore.dev/memory-gib"
        val api = RecordingKubernetesApi()
        api.answers["GET $podPath"] = pod + ("metadata" to (metadata + ("annotations" to annotations)))

        assertEquals(settings.sizes.live, KubernetesSandboxCluster(api, settings).find("abc123")!!.spec.size)
    }

    @Test
    fun `find of a pod with a vCPU that is not a number says to fix the annotation`() {
        val message = findFailure(podWithAnnotation("kore.dev/vcpu", "many")).message!!

        assertTrue(message.contains("kore.dev/vcpu"), message)
        assertTrue(message.contains("Fix the value"), message)
    }

    @Test
    fun `a sandbox that the adapter created with services is read back with the same services`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        cluster.create(spec.copy(services = listOf("postgresql")), "session-1", startedAt)
        api.answers["GET $podPath"] = api.calls.single().body!!

        assertEquals(listOf("postgresql"), cluster.find("abc123")!!.spec.services)
    }

    @Test
    fun `a pod that names two services is read with both`() {
        val api = RecordingKubernetesApi()
        api.answers["GET $podPath"] = podWithAnnotation("kore.dev/services", "postgresql,valkey")

        val record = KubernetesSandboxCluster(api, settings).find("abc123")!!

        assertEquals(listOf("postgresql", "valkey"), record.spec.services)
    }

    @Test
    fun `a sandbox that the adapter created with no service is read back with an empty list`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        cluster.create(spec, "session-1", startedAt)
        api.answers["GET $podPath"] = api.calls.single().body!!

        assertEquals(emptyList<String>(), cluster.find("abc123")!!.spec.services)
    }

    @Test
    fun `find of a pod of a shape with no vCPU annotation says to add that annotation`() {
        val pod = podWithAnnotation("kore.dev/size", "shape")
        val metadata = child(pod, "metadata")
        val annotations = child(metadata, "annotations") - "kore.dev/vcpu"

        val message = findFailure(pod + ("metadata" to (metadata + ("annotations" to annotations)))).message!!

        assertEquals(
            "The pod agent-sandbox-abc123 names the size shape and has no annotation kore.dev/vcpu. " +
                "Add kore.dev/vcpu to the pod, so the service can read its size.",
            message,
        )
    }

    @Test
    fun `create answers with the existing record when the API answers 409 AlreadyExists`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        val existing = cluster.create(spec, "session-1", startedAt)
        api.answers["GET $podPath"] = api.calls.single().body!!
        api.failures["POST $podsPath"] = KubernetesApiError(409, podsPath, "AlreadyExists")

        assertEquals(existing, cluster.create(spec, "session-1", startedAt))
    }

    @Test
    fun `find of an unknown id gives null when the API answers 404`() {
        val api = RecordingKubernetesApi()

        assertNull(KubernetesSandboxCluster(api, settings).find("missing"))

        assertEquals(
            listOf(ApiCall("GET", "$podsPath/agent-sandbox-missing", null)),
            api.calls,
        )
    }

    @Test
    fun `find of a pod with a bad kore dev state value fails with a message that names the pod and the annotation and says to fix the value`() {
        val message = findFailure(podWithAnnotation("kore.dev/state", "SLEEPING")).message!!

        assertTrue(message.contains("agent-sandbox-abc123"), message)
        assertTrue(message.contains("kore.dev/state"), message)
        assertTrue(message.contains("Fix the value"), message)
    }

    @Test
    fun `find of a pod with a bad timestamp annotation fails with a message that names the pod and the annotation and says to fix the value`() {
        val message = findFailure(podWithAnnotation("kore.dev/started-at", "yesterday")).message!!

        assertTrue(message.contains("agent-sandbox-abc123"), message)
        assertTrue(message.contains("kore.dev/started-at"), message)
        assertTrue(message.contains("Fix the value"), message)
    }

    @Test
    fun `a sandbox that the adapter created with a key is listed with the same key in its spec`() {
        val keyed = spec.copy(requestKey = "start-7f3a")
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        val created = cluster.create(keyed, "session-1", startedAt)
        val pod = api.calls.single().body!!
        api.answers["GET $podsPath?labelSelector=kore.dev%2Fsuborg%3Dfactory"] = mapOf("items" to listOf(pod))
        api.answers["GET $podPath"] = pod

        val listed = cluster.list("factory").single()

        assertEquals("start-7f3a", listed.spec.requestKey)
        assertEquals(keyed, listed.spec)
        assertEquals(created, listed)
        assertEquals(created, cluster.find("abc123"))
    }

    @Test
    fun `a sandbox that the adapter created without a key is listed with no key`() {
        val api = RecordingKubernetesApi()
        val cluster = KubernetesSandboxCluster(api, settings)
        cluster.create(spec, "session-1", startedAt)
        val pod = api.calls.single().body!!
        api.answers["GET $podsPath?labelSelector=kore.dev%2Fsuborg%3Dfactory"] = mapOf("items" to listOf(pod))

        assertNull(cluster.list("factory").single().spec.requestKey)
    }

    @Test
    fun `create of a spec with a key that is not a valid label value posts no pod`() {
        val api = RecordingKubernetesApi()

        val error =
            assertThrows(IllegalArgumentException::class.java) {
                KubernetesSandboxCluster(api, settings).create(spec.copy(requestKey = "has space"), "session-1", startedAt)
            }

        assertTrue(error.message!!.contains("request key"), error.message)
        assertTrue(api.calls.isEmpty())
    }

    @Suppress("UNCHECKED_CAST")
    private fun agentContainerName(): String {
        val containers = child(PodManifests.forSandbox(spec, settings), "spec").getValue("containers")
        return (containers as List<Map<String, Any?>>).single().getValue("name") as String
    }

    private fun runEndedWith(phase: String, container: String, state: Map<String, Any?>): Boolean {
        val api = RecordingKubernetesApi()
        val status = mapOf("phase" to phase, "containerStatuses" to listOf(mapOf("name" to container, "state" to state)))
        api.answers["GET $podPath"] = createdPod() + ("status" to status)
        return KubernetesSandboxCluster(api, settings).runEnded("abc123")
    }

    @Test
    fun `the adapter reads a failed pod and an ended agent container`() {
        val running = mapOf("running" to mapOf("startedAt" to "2026-12-21T08:00:00Z"))
        val completed = mapOf("terminated" to mapOf("exitCode" to 0, "reason" to "Completed"))
        val crashed = mapOf("terminated" to mapOf("exitCode" to 137, "reason" to "OOMKilled"))

        assertTrue(runEndedWith("Failed", agentContainerName(), running))
        assertTrue(runEndedWith("Running", agentContainerName(), completed))
        assertTrue(runEndedWith("Running", agentContainerName(), crashed))
        assertFalse(runEndedWith("Running", agentContainerName(), running))
        assertFalse(runEndedWith("Running", "postgresql", crashed))
    }

    @Test
    fun `the adapter reads no ended run for a pod with no status, or for no pod`() {
        val api = RecordingKubernetesApi()
        api.answers["GET $podPath"] = createdPod()
        val cluster = KubernetesSandboxCluster(api, settings)

        assertFalse(cluster.runEnded("abc123"))
        assertFalse(cluster.runEnded("missing"))
    }

    @Test
    fun `delete deletes the pod named agent-sandbox-id`() {
        val api = RecordingKubernetesApi()
        api.answers["DELETE $podPath"] = emptyMap()

        KubernetesSandboxCluster(api, settings).delete("abc123")

        assertEquals(listOf(ApiCall("DELETE", podPath, null)), api.calls)
    }

    @Test
    fun `delete of an unknown pod answers without an error when the API answers 404`() {
        val api = RecordingKubernetesApi()

        KubernetesSandboxCluster(api, settings).delete("abc123")

        assertEquals(listOf(ApiCall("DELETE", podPath, null)), api.calls)
    }

    @Test
    fun `delete rethrows the error when the API answers 403`() {
        val api = RecordingKubernetesApi()
        api.failures["DELETE $podPath"] = KubernetesApiError(403, podPath, "forbidden")

        val error = assertThrows(KubernetesApiError::class.java) { KubernetesSandboxCluster(api, settings).delete("abc123") }

        assertEquals(403, error.status)
    }
}
