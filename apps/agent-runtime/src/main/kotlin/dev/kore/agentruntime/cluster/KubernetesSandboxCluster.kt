package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Instant
import java.time.format.DateTimeParseException

class KubernetesSandboxCluster(private val api: KubernetesApi, private val settings: AgentRuntimeSettings) :
    SandboxCluster {
    override val servesStarts = false

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
        val state = if (holder == null) SandboxState.WARM else SandboxState.HELD
        val manifest = PodManifests.forSandbox(spec, settings)
        val annotations =
            buildMap<String, Any?> {
                put(STATE, state.name)
                put(SIZE, spec.size.name)
                put(VCPU, spec.size.vcpu.toString())
                put(MEMORY_GIB, spec.size.memoryGiB.toString())
                if (spec.services.isNotEmpty()) put(SERVICES, spec.services.joinToString(SERVICE_SEPARATOR))
                put(STARTED_AT, startedAt.toString())
                put(LAST_ACTIVE_AT, startedAt.toString())
                if (holder != null) put(HOLDER, holder)
                spec.workerIdentityId?.let { put(WORKER_IDENTITY, it) }
                if (spec.signIn) put(SIGN_IN, "true")
            }
        val body = manifest + ("metadata" to (map(manifest, "metadata") + ("annotations" to annotations)))
        try {
            api.post(podsPath(), body)
        } catch (error: KubernetesApiError) {
            if (error.status == CONFLICT) return find(spec.id) ?: throw error
            throw error
        }
        return SandboxRecord(spec, state, holder, startedAt, startedAt)
    }

    override fun find(id: String): SandboxRecord? = podOf(id)?.let { recordOf(it, id) }

    override fun runEnded(id: String): Boolean {
        val status = map(podOf(id) ?: return false, "status")
        return status["phase"] == "Failed" ||
            list(status, "containerStatuses").any { it["name"] == AGENT_CONTAINER && "terminated" in map(it, "state") }
    }

    private fun podOf(id: String): Map<String, Any?>? =
        try {
            api.get(podPath(id))
        } catch (error: KubernetesApiError) {
            if (error.status != NOT_FOUND) throw error
            null
        }

    override fun list(suborg: String): List<SandboxRecord> {
        val selector = URLEncoder.encode("$SUBORG=$suborg", StandardCharsets.UTF_8)
        val pods = api.get("${podsPath()}?labelSelector=$selector")
        return list(pods, "items").map { pod -> recordOf(pod, idOf(pod)) }
    }

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord {
        val patch = mapOf("metadata" to mapOf("annotations" to mapOf(STATE to state.name, HOLDER to holder)))
        val pod =
            try {
                api.patch(podPath(id), patch)
            } catch (error: KubernetesApiError) {
                if (error.status == NOT_FOUND) throw SandboxNotFound(id)
                throw error
            }
        return recordOf(pod, id)
    }

    override fun delete(id: String) {
        try {
            api.delete(podPath(id))
        } catch (error: KubernetesApiError) {
            if (error.status != NOT_FOUND) throw error
        }
    }

    private fun recordOf(pod: Map<String, Any?>, id: String): SandboxRecord {
        val metadata = map(pod, "metadata")
        val labels = map(metadata, "labels")
        val annotations = map(metadata, "annotations")
        val spec =
            SandboxSpec(
                id = text(labels, "kore.dev/sandbox", id),
                suborg = text(labels, SUBORG, id),
                lane = text(labels, "kore.dev/lane", id),
                product = text(labels, "kore.dev/product", id),
                idea = text(labels, "kore.dev/idea", id),
                size = sizeOf(annotations, id),
                requestKey = labels[PodManifests.REQUEST_KEY_LABEL] as String?,
                services = (annotations[SERVICES] as String?)?.split(SERVICE_SEPARATOR).orEmpty(),
                workerIdentityId = annotations[WORKER_IDENTITY] as String?,
                signIn = annotations[SIGN_IN] == "true",
            )
        return SandboxRecord(
            spec = spec,
            state = parsed(STATE, annotations, id) { SandboxState.valueOf(it) },
            holder = annotations[HOLDER] as String?,
            startedAt = parsed(STARTED_AT, annotations, id) { Instant.parse(it) },
            lastActiveAt = parsed(LAST_ACTIVE_AT, annotations, id) { Instant.parse(it) },
        )
    }

    private fun podsPath(): String = "/api/v1/namespaces/${settings.pod.namespace}/pods"

    private fun podPath(id: String): String = "${podsPath()}/$POD_PREFIX$id"

    @Suppress("UNCHECKED_CAST")
    private fun map(parent: Map<String, Any?>, key: String): Map<String, Any?> =
        parent[key] as Map<String, Any?>? ?: emptyMap()

    @Suppress("UNCHECKED_CAST")
    private fun list(parent: Map<String, Any?>, key: String): List<Map<String, Any?>> =
        parent[key] as List<Map<String, Any?>>? ?: emptyList()

    private fun idOf(pod: Map<String, Any?>): String =
        (map(pod, "metadata")["name"] as String?)?.removePrefix(POD_PREFIX)
            ?: error(
                "A pod in the list of the namespace ${settings.pod.namespace} has no metadata name. " +
                    "Delete the pod, so the service can list the agent sandboxes.",
            )

    private fun text(source: Map<String, Any?>, key: String, id: String): String =
        source[key] as String?
            ?: error("The pod agent-sandbox-$id has no $key. Delete the pod, or add $key to it, so the service can read it.")

    private fun <T> parsed(key: String, annotations: Map<String, Any?>, id: String, parse: (String) -> T): T {
        val value = text(annotations, key, id)
        return try {
            parse(value)
        } catch (_: IllegalArgumentException) {
            invalid(key, value, id)
        } catch (_: DateTimeParseException) {
            invalid(key, value, id)
        }
    }

    private fun invalid(key: String, value: String, id: String): Nothing =
        error("The pod agent-sandbox-$id has the value $value in the annotation $key. Fix the value of $key on the pod.")

    private fun sizeOf(annotations: Map<String, Any?>, id: String): SandboxSize {
        val name = text(annotations, SIZE, id)
        val missing = listOf(VCPU, MEMORY_GIB).firstOrNull { annotations[it] == null }
        if (missing != null) return sizeNamed(name, missing, id)
        return SandboxSize(
            name,
            parsed(VCPU, annotations, id) { it.toInt() },
            parsed(MEMORY_GIB, annotations, id) { it.toInt() },
        )
    }

    private fun sizeNamed(name: String, missing: String, id: String): SandboxSize =
        listOf(settings.sizes.standard, settings.sizes.live).firstOrNull { it.name == name }
            ?: error(
                "The pod agent-sandbox-$id names the size $name and has no annotation $missing. " +
                    "Add $missing to the pod, so the service can read its size.",
            )

    private companion object {
        const val NOT_FOUND = 404
        const val CONFLICT = 409
        const val POD_PREFIX = "agent-sandbox-"
        const val AGENT_CONTAINER = "sandbox"
        const val SUBORG = "kore.dev/suborg"
        const val STATE = "kore.dev/state"
        const val SIZE = "kore.dev/size"
        const val VCPU = "kore.dev/vcpu"
        const val MEMORY_GIB = "kore.dev/memory-gib"
        const val SERVICES = "kore.dev/services"
        const val SERVICE_SEPARATOR = ","
        const val HOLDER = "kore.dev/holder"
        const val WORKER_IDENTITY = "kore.dev/worker-identity"
        const val SIGN_IN = "kore.dev/sign-in"
        const val STARTED_AT = "kore.dev/started-at"
        const val LAST_ACTIVE_AT = "kore.dev/last-active-at"
    }
}
