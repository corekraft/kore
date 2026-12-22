package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

interface SandboxIds {
    fun next(): String
}

class SandboxService(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
) {
    private val suborgLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val kept = ConcurrentHashMap<String, SandboxRecord>()

    fun start(request: SandboxRequest): SandboxView =
        suborgLocks.computeIfAbsent(request.suborg) { ReentrantLock() }.withLock { startLocked(request) }

    private fun startLocked(request: SandboxRequest): SandboxView {
        val existing = cluster.list(request.suborg)
        val repeated = request.requestKey?.let { key ->
            existing.firstOrNull { it.spec.suborg == request.suborg && it.spec.requestKey == key }
        }
        if (repeated != null) return view(repeated)
        val quota = settings.quotaOf(request.suborg)
        val counted = existing.count { it.spec.suborg == request.suborg && it.state != SandboxState.GONE }
        if (counted >= quota) throw QuotaExceeded(request.suborg, quota)
        val size = if (request.live) settings.sizes.live else settings.sizes.standard
        val spec = SandboxSpec(
            ids.next(),
            request.suborg,
            request.lane,
            request.product,
            request.idea,
            size,
            request.requestKey,
        )
        return view(cluster.create(spec, request.holder, clock.instant()))
    }

    fun get(id: String): SandboxView {
        val record = find(id)
        if (record.endedBy == SandboxEnd.EXPIRY && record.state in ENDING) throw SandboxExpired()
        return view(record)
    }

    fun touch(id: String) {
        keep(find(id)) { it.copy(lastActiveAt = clock.instant()) }
    }

    fun startedSuborgs(): Set<String> = suborgLocks.keys.toSet()

    fun records(suborg: String): List<SandboxRecord> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .map { merged(it) }

    fun expire(id: String) {
        val record = find(id)
        val state = SandboxTransitions.next(record.state, SandboxEvent.BEGIN_ARCHIVE)
        keep(record) { it.copy(state = state, endedBy = SandboxEnd.EXPIRY) }
        cluster.setState(id, state, record.holder)
    }

    fun list(suborg: String): List<SandboxView> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .sortedWith(compareBy<SandboxRecord> { it.startedAt }.thenBy { it.spec.id })
        .map { view(it) }

    private fun find(id: String): SandboxRecord =
        cluster.find(id)?.let { merged(it) } ?: throw SandboxNotFound(id)

    private fun merged(live: SandboxRecord): SandboxRecord = kept[live.spec.id]?.let { over(live, it) } ?: live

    private fun over(live: SandboxRecord, own: SandboxRecord): SandboxRecord =
        live.copy(lastActiveAt = own.lastActiveAt, endedBy = own.endedBy)

    private fun keep(record: SandboxRecord, change: (SandboxRecord) -> SandboxRecord) {
        kept.compute(record.spec.id) { _, own -> change(own?.let { over(record, it) } ?: record) }
    }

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

    private companion object {
        val ENDING = setOf(SandboxState.ARCHIVING, SandboxState.GONE)
    }
}
