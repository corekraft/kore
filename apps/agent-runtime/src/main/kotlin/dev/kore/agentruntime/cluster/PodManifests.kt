package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.services.CatalogService
import dev.kore.agentruntime.services.ServiceCatalog
import dev.kore.agentruntime.settings.AgentRuntimeSettings

object PodManifests {
    const val REQUEST_KEY_LABEL = "kore.dev/request-key"
    private const val TAINT_KEY = "kore.dev/agent-sandbox"
    private const val STARTUP_PROBE_PERIOD_SECONDS = 1
    private const val STARTUP_PROBE_FAILURES = 60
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
        val catalog = ServiceCatalog(settings.serviceImageRepository)
        val services =
            spec.services.map { name ->
                requireNotNull(catalog.find(name)) {
                    "The agent sandbox ${spec.id} names the service $name, and the catalog has no such service. " +
                        "Use ${catalog.names.joinToString(", ")}."
                }
            }
        val quantities =
            mapOf(
                "cpu" to (spec.size.vcpu - 1).toString(),
                "memory" to "${spec.size.memoryGiB}Gi",
            )
        val container =
            buildMap<String, Any> {
                put("name", "sandbox")
                put("image", settings.pod.image)
                if (settings.pod.command.isNotEmpty()) put("command", settings.pod.command)
                put("resources", mapOf("requests" to quantities, "limits" to quantities))
                if (services.isNotEmpty()) {
                    put("env", variables(services.flatMap { it.agentEnvironment.toList() }.toMap()))
                }
            }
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
                if (services.isNotEmpty()) {
                    put("initContainers", services.map { sidecar(it) })
                    put("volumes", services.map { dataVolume(it) })
                }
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

    private fun sidecar(service: CatalogService): Map<String, Any> {
        val quantities = mapOf("cpu" to "${service.cpuMillis}m", "memory" to "${service.memoryMiB}Mi")
        return mapOf(
            "name" to service.name,
            "image" to service.image,
            "restartPolicy" to "Always",
            "args" to service.arguments,
            "env" to variables(service.environment),
            "resources" to mapOf("requests" to quantities, "limits" to quantities),
            "startupProbe" to
                mapOf(
                    "exec" to mapOf("command" to service.readinessCommand),
                    "periodSeconds" to STARTUP_PROBE_PERIOD_SECONDS,
                    "failureThreshold" to STARTUP_PROBE_FAILURES,
                ),
            "volumeMounts" to listOf(mapOf("name" to volumeName(service), "mountPath" to service.dataMountPath)),
        )
    }

    private fun dataVolume(service: CatalogService): Map<String, Any> =
        mapOf("name" to volumeName(service), "emptyDir" to mapOf("sizeLimit" to service.dataSizeLimit))

    private fun volumeName(service: CatalogService): String = "${service.name}-data"

    private fun variables(environment: Map<String, String>): List<Map<String, String>> =
        environment.map { (name, value) -> mapOf("name" to name, "value" to value) }
}
