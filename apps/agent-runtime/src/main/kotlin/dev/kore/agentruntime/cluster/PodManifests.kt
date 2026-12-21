package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings

object PodManifests {
    const val REQUEST_KEY_LABEL = "kore.dev/request-key"
    private const val TAINT_KEY = "kore.dev/agent-sandbox"
    private val LABEL_VALUE = Regex("[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?")

    fun forSandbox(spec: SandboxSpec, settings: AgentRuntimeSettings): Map<String, Any> {
        require(settings.pod.image.isNotBlank()) {
            "The setting agent-runtime.pod.image is empty. Set agent-runtime.pod.image to the image of the agent sandbox."
        }
        require(spec.size.vcpu >= 2) {
            "The size ${spec.size.name} has ${spec.size.vcpu} vCPU. " +
                "A Kata guest gets the cpu limit plus 1 vCPU, so set agent-runtime.sizes.${spec.size.name}.vcpu to 2 or more."
        }
        spec.requestKey?.let { key ->
            require(LABEL_VALUE.matches(key)) {
                "The request key $key of the agent sandbox ${spec.id} is not a valid label value. " +
                    "A key has at most 63 characters of letters, digits, -, _ and ., and must start and end with a letter or a digit. " +
                    "Use a key that follows this rule."
            }
        }
        val quantities =
            mapOf(
                "cpu" to (spec.size.vcpu - 1).toString(),
                "memory" to "${spec.size.memoryGiB}Gi",
            )
        val container =
            mapOf(
                "name" to "sandbox",
                "image" to settings.pod.image,
                "resources" to mapOf("requests" to quantities, "limits" to quantities),
            )
        val podSpec =
            buildMap<String, Any> {
                if (settings.pod.runtimeClassName.isNotEmpty()) {
                    put("runtimeClassName", settings.pod.runtimeClassName)
                }
                put("restartPolicy", "Never")
                put("automountServiceAccountToken", false)
                put("nodeSelector", mapOf(TAINT_KEY to "true"))
                put(
                    "tolerations",
                    listOf(
                        mapOf(
                            "key" to TAINT_KEY,
                            "operator" to "Equal",
                            "value" to "true",
                            "effect" to "NoSchedule",
                        ),
                    ),
                )
                put("containers", listOf(container))
            }
        return mapOf(
            "apiVersion" to "v1",
            "kind" to "Pod",
            "metadata" to
                mapOf(
                    "name" to "agent-sandbox-${spec.id}",
                    "namespace" to settings.pod.namespace,
                    "labels" to
                        buildMap<String, Any> {
                            put("kore.dev/suborg", spec.suborg)
                            put("kore.dev/lane", spec.lane)
                            put("kore.dev/product", spec.product)
                            put("kore.dev/idea", spec.idea)
                            put("kore.dev/sandbox", spec.id)
                            spec.requestKey?.let { put(REQUEST_KEY_LABEL, it) }
                        },
                ),
            "spec" to podSpec,
        )
    }
}
