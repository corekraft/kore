package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock

interface SandboxIds {
    fun next(): String
}

class SandboxService(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
) {
    fun start(request: SandboxRequest): SandboxView {
        val quota = settings.quotaOf(request.suborg)
        val counted = cluster.list(request.suborg).count {
            it.spec.suborg == request.suborg && it.state != SandboxState.GONE
        }
        if (counted >= quota) throw QuotaExceeded(request.suborg, quota)
        val size = if (request.live) settings.sizes.live else settings.sizes.standard
        val spec = SandboxSpec(ids.next(), request.suborg, request.lane, request.product, request.idea, size)
        return view(cluster.create(spec, request.holder, clock.instant()))
    }

    fun get(id: String): SandboxView = view(cluster.find(id) ?: throw SandboxNotFound(id))

    fun list(suborg: String): List<SandboxView> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .sortedWith(compareBy<SandboxRecord> { it.startedAt }.thenBy { it.spec.id })
        .map { view(it) }

    private fun view(record: SandboxRecord): SandboxView = SandboxView(
        id = record.spec.id,
        suborg = record.spec.suborg,
        lane = record.spec.lane,
        product = record.spec.product,
        idea = record.spec.idea,
        holder = if (record.state == SandboxState.WARM) null else record.holder,
        state = record.state,
        size = record.spec.size,
        startedAt = record.startedAt,
        links = linksOf(record.spec),
    )

    private fun linksOf(spec: SandboxSpec): SandboxLinks = SandboxLinks(
        telemetry = link(settings.links.telemetryBase, spec),
        transcript = link(settings.links.transcriptBase, spec),
    )

    private fun link(base: String, spec: SandboxSpec): String = "${base.trimEnd('/')}/${spec.suborg}/${spec.id}"
}
