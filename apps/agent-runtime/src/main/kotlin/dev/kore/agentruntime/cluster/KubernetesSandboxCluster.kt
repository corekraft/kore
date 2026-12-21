package dev.kore.agentruntime.cluster

import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant

class KubernetesSandboxCluster(private val api: KubernetesApi, private val settings: AgentRuntimeSettings) :
    SandboxCluster {
    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
        val state = if (holder == null) SandboxState.WARM else SandboxState.HELD
        val manifest = PodManifests.forSandbox(spec, settings)
        val annotations =
            buildMap<String, Any?> {
                put(STATE, state.name)
                put(SIZE, spec.size.name)
                put(STARTED_AT, startedAt.toString())
                put(LAST_ACTIVE_AT, startedAt.toString())
                if (holder != null) put(HOLDER, holder)
            }
        val body = manifest + ("metadata" to (map(manifest, "metadata") + ("annotations" to annotations)))
        api.post(podsPath(), body)
        return SandboxRecord(spec, state, holder, startedAt, startedAt)
    }

    override fun find(id: String): SandboxRecord? {
        val pod =
            try {
                api.get(podPath(id))
            } catch (error: KubernetesApiError) {
                if (error.status == NOT_FOUND) return null
                throw error
            }
        val metadata = map(pod, "metadata")
        val labels = map(metadata, "labels")
        val annotations = map(metadata, "annotations")
        val spec =
            SandboxSpec(
                id = text(labels, "kore.dev/sandbox", id),
                suborg = text(labels, "kore.dev/suborg", id),
                lane = text(labels, "kore.dev/lane", id),
                product = text(labels, "kore.dev/product", id),
                idea = text(labels, "kore.dev/idea", id),
                size = sizeNamed(text(annotations, SIZE, id), id),
            )
        return SandboxRecord(
            spec = spec,
            state = SandboxState.valueOf(text(annotations, STATE, id)),
            holder = annotations[HOLDER] as String?,
            startedAt = Instant.parse(text(annotations, STARTED_AT, id)),
            lastActiveAt = Instant.parse(text(annotations, LAST_ACTIVE_AT, id)),
        )
    }

    override fun list(suborg: String): List<SandboxRecord> = throw NotImplementedError()

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord =
        throw NotImplementedError()

    override fun delete(id: String) {
        try {
            api.delete(podPath(id))
        } catch (error: KubernetesApiError) {
            if (error.status != NOT_FOUND) throw error
        }
    }

    private fun podsPath(): String = "/api/v1/namespaces/${settings.pod.namespace}/pods"

    private fun podPath(id: String): String = "${podsPath()}/agent-sandbox-$id"

    @Suppress("UNCHECKED_CAST")
    private fun map(parent: Map<String, Any?>, key: String): Map<String, Any?> =
        parent[key] as Map<String, Any?>? ?: emptyMap()

    private fun text(source: Map<String, Any?>, key: String, id: String): String =
        source[key] as String?
            ?: error("The pod agent-sandbox-$id has no $key. Delete the pod, or add $key to it, so the service can read it.")

    private fun sizeNamed(name: String, id: String): SandboxSize =
        listOf(settings.sizes.standard, settings.sizes.live).firstOrNull { it.name == name }
            ?: error(
                "The pod agent-sandbox-$id names the size $name. " +
                    "Use standard or live in the annotation $SIZE.",
            )

    private companion object {
        const val NOT_FOUND = 404
        const val STATE = "kore.dev/state"
        const val SIZE = "kore.dev/size"
        const val HOLDER = "kore.dev/holder"
        const val STARTED_AT = "kore.dev/started-at"
        const val LAST_ACTIVE_AT = "kore.dev/last-active-at"
    }
}
