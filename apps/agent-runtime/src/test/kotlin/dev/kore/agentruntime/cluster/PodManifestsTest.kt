package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PodManifestsTest {
    private fun settings(
        runtimeClassName: String = "",
        image: String = "registry.example/agent-sandbox:1",
    ): AgentRuntimeSettings =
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
                    runtimeClassName = runtimeClassName,
                    image = image,
                ),
        )

    private fun spec(size: SandboxSize): SandboxSpec =
        SandboxSpec(
            id = "abc123",
            suborg = "factory",
            lane = "agent-runtime",
            product = "agent-runtime",
            idea = "run-each-agent-session-in-a-throwaway-sandbox",
            size = size,
        )

    @Suppress("UNCHECKED_CAST")
    private fun child(map: Map<String, Any?>, key: String): Map<String, Any?> = map.getValue(key) as Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    private fun children(map: Map<String, Any?>, key: String): List<Map<String, Any?>> =
        map.getValue(key) as List<Map<String, Any?>>

    private fun container(manifest: Map<String, Any?>): Map<String, Any?> =
        children(child(manifest, "spec"), "containers").single()

    @Test
    fun `the manifest has the labels of the spec and the name agent-sandbox-id`() {
        val settings = settings()
        val manifest = PodManifests.forSandbox(spec(settings.sizes.standard), settings)
        val metadata = child(manifest, "metadata")

        assertEquals("v1", manifest["apiVersion"])
        assertEquals("Pod", manifest["kind"])
        assertEquals("agent-sandbox-abc123", metadata["name"])
        assertEquals("agent-sandboxes", metadata["namespace"])
        assertEquals(
            mapOf(
                "kore.dev/suborg" to "factory",
                "kore.dev/lane" to "agent-runtime",
                "kore.dev/product" to "agent-runtime",
                "kore.dev/idea" to "run-each-agent-session-in-a-throwaway-sandbox",
                "kore.dev/sandbox" to "abc123",
            ),
            metadata["labels"],
        )
        assertEquals("registry.example/agent-sandbox:1", container(manifest)["image"])

        val noImage = settings(image = "")
        val imageRefusal =
            assertThrows(IllegalArgumentException::class.java) {
                PodManifests.forSandbox(spec(noImage.sizes.standard), noImage)
            }
        assertTrue(imageRefusal.message!!.contains("agent-runtime.pod.image"))
    }

    @Test
    fun `requests and limits equal the size - standard is cpu 1 and memory 2Gi, live is cpu 3 and memory 6Gi`() {
        val settings = settings()

        val standard = container(PodManifests.forSandbox(spec(settings.sizes.standard), settings))
        val live = container(PodManifests.forSandbox(spec(settings.sizes.live), settings))

        assertEquals(mapOf("cpu" to "1", "memory" to "2Gi"), child(child(standard, "resources"), "limits"))
        assertEquals(mapOf("cpu" to "1", "memory" to "2Gi"), child(child(standard, "resources"), "requests"))
        assertEquals(mapOf("cpu" to "3", "memory" to "6Gi"), child(child(live, "resources"), "limits"))
        assertEquals(mapOf("cpu" to "3", "memory" to "6Gi"), child(child(live, "resources"), "requests"))

        val sizeRefusal =
            assertThrows(IllegalArgumentException::class.java) {
                PodManifests.forSandbox(spec(SandboxSize("tiny", 1, 2)), settings)
            }
        assertTrue(sizeRefusal.message!!.contains("agent-runtime.sizes.tiny.vcpu"))
    }

    @Test
    fun `the manifest tolerates the taint kore dev agent-sandbox=true NoSchedule and selects the node label kore dev agent-sandbox=true`() {
        val settings = settings()
        val podSpec = child(PodManifests.forSandbox(spec(settings.sizes.standard), settings), "spec")

        assertEquals(
            listOf(
                mapOf(
                    "key" to "kore.dev/agent-sandbox",
                    "operator" to "Equal",
                    "value" to "true",
                    "effect" to "NoSchedule",
                ),
            ),
            podSpec["tolerations"],
        )
        assertEquals(mapOf("kore.dev/agent-sandbox" to "true"), podSpec["nodeSelector"])
    }

    @Test
    fun `the manifest has no env variable, no secret volume, no hostPath volume and automountServiceAccountToken false`() {
        val settings = settings()
        val podSpec = child(PodManifests.forSandbox(spec(settings.sizes.live), settings), "spec")
        val volumes = (podSpec["volumes"] as List<*>?).orEmpty()

        assertFalse(container(mapOf("spec" to podSpec)).containsKey("env"))
        assertFalse(container(mapOf("spec" to podSpec)).containsKey("envFrom"))
        assertTrue(volumes.none { (it as Map<*, *>).containsKey("secret") })
        assertTrue(volumes.none { (it as Map<*, *>).containsKey("hostPath") })
        assertEquals(false, podSpec["automountServiceAccountToken"])
    }

    @Test
    fun `a non-empty runtime-class-name in the settings sets runtimeClassName, and an empty one leaves it out`() {
        val standard = settings().sizes.standard

        val kata = child(PodManifests.forSandbox(spec(standard), settings("kata-qemu-runtime-rs")), "spec")
        val none = child(PodManifests.forSandbox(spec(standard), settings("")), "spec")

        assertEquals("kata-qemu-runtime-rs", kata["runtimeClassName"])
        assertFalse(none.containsKey("runtimeClassName"))
    }

    @Test
    fun `restartPolicy is Never`() {
        val settings = settings()
        val podSpec = child(PodManifests.forSandbox(spec(settings.sizes.standard), settings), "spec")

        assertEquals("Never", podSpec["restartPolicy"])
    }
}
