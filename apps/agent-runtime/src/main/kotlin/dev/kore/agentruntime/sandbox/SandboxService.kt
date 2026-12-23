package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.SHAPE_CONFLICT
import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.SANDBOX_CONFLICT
import dev.kore.agentruntime.identity.SANDBOX_ENDED
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.services.ServiceCatalog
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.shape.ShapeCheck
import dev.kore.agentruntime.shape.ShapeRefusal
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import org.slf4j.LoggerFactory

interface SandboxIds {
    fun next(): String
}

data class StartResult(val view: SandboxView, val replayed: Boolean)

private const val SHAPE_SIZE_NAME = "shape"
private const val MAX_IDENTITY_HOURS = 24
private const val MAX_IDENTITY_ATTEMPTS = 8
private const val SUSPEND_OFF =
    "blocked: suspend is off on this service, because a suspend writes the memory of an agent sandbox " +
        "to a snapshot; leave it running, or stop it"

class SandboxService(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
    private val archive: ArchivePort = ArchivePort { ArchiveResult.Failed("no archive adapter is set") },
    pool: WarmPool? = null,
    private val admission: AdmissionPort? = null,
    private val identity: WorkerIdentityPort? = null,
    private val commands: CommandLog = CommandLog(),
) {
    private val log = LoggerFactory.getLogger(SandboxService::class.java)
    private val pool = pool ?: WarmPool(cluster, settings, clock, ids, admission)
    private val suborgLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val sandboxLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val kept = ConcurrentHashMap<String, SandboxRecord>()
    private val issueEnds = ConcurrentHashMap<String, Instant>()
    private val waitingMarks = ConcurrentHashMap<String, Boolean>()
    private val catalog = ServiceCatalog(settings.serviceImageRepository)
    private val shapes = ShapeCheck(settings.shapeLimits)

    fun start(request: SandboxRequest): SandboxView = startReporting(request).view

    fun startReporting(request: SandboxRequest, requireStartsOn: () -> Unit = {}): StartResult =
        locked(suborgLocks, request.suborg) { startLocked(request, requireStartsOn) }

    private fun startLocked(request: SandboxRequest, requireStartsOn: () -> Unit): StartResult {
        val existing = cluster.list(request.suborg)
        val repeated = request.requestKey?.let { key ->
            (gone() + existing).firstOrNull { it.spec.suborg == request.suborg && it.spec.requestKey == key }
        }
        if (repeated != null) {
            if (repeated.spec.signIn != request.signIn) throw SignInChanged()
            return StartResult(view(repeated), true)
        }
        val asked = request.requestKey?.let { "${request.suborg}/$it" }
        if (waitingMarks[asked.orEmpty()] == !request.signIn) throw SignInChanged()
        requireStartsOn()
        val services = knownServices(request.services)
        val size = sizeOf(request)
        val quota = settings.quotaOf(request.suborg)
        val leftOfThisStart = request.requestKey?.let { keyedIds(request.suborg, it) }.orEmpty()
        val counted = existing.count {
            it.spec.suborg == request.suborg && it.state != SandboxState.GONE &&
                !(it.state == SandboxState.HELD && it.spec.id in leftOfThisStart)
        }
        if (counted >= quota) throw QuotaExceeded(request.suborg, quota)
        val spec = SandboxSpec(
            idFor(request),
            request.suborg,
            request.lane,
            request.product,
            request.idea,
            size,
            request.requestKey,
            services,
            signIn = request.signIn,
        )
        val created = try {
            createAdmitted(spec, request.holder)
        } catch (waiting: SandboxWaiting) {
            asked?.let { waitingMarks[it] = request.signIn }
            throw waiting
        }
        asked?.let(waitingMarks::remove)
        return StartResult(view(created), false)
    }

    private fun createAdmitted(spec: SandboxSpec, holder: String, attempt: Int = 1): SandboxRecord {
        admit(spec)
        return try {
            admission.releasingOnFailure(spec.id, cluster) { createIdentified(spec, holder) }.also { issueEnds.remove(spec.id) }
        } catch (refused: IdentityRefused) {
            val key = spec.requestKey
            if (admission == null || key == null || refused.code != SANDBOX_ENDED) throw refused
            if (attempt == MAX_IDENTITY_ATTEMPTS) {
                throw IdentityRefused(
                    refused.code,
                    "blocked: the worker identities of this Idempotency-Key are used up; send a new Idempotency-Key",
                )
            }
            createAdmitted(spec.copy(id = keyedIds(spec.suborg, key)[attempt]), holder, attempt + 1)
        }
    }

    private fun createIdentified(spec: SandboxSpec, holder: String): SandboxRecord {
        val identified = identify(spec, holder)
        return try {
            cluster.create(identified, holder, clock.instant())
        } catch (failed: RuntimeException) {
            if (cluster.confirmsNone(identified.id, failed)) {
                runCatching { revoke(identified) }.onFailure { failed.addSuppressed(it) }
            }
            throw failed
        }
    }

    private fun identify(spec: SandboxSpec, holder: String): SandboxSpec {
        val port = identity ?: return spec
        val hours = minOf(settings.expiry.aliveHours, MAX_IDENTITY_HOURS).toLong()
        val answer = port.issue(
            IdentityRequest(
                sandboxId = spec.id,
                suborg = spec.suborg,
                product = spec.product,
                lane = spec.lane,
                idea = spec.idea,
                requestedBy = holder,
                egress = emptyList(),
                secrets = emptyList(),
                expiresAt = issueEnd(spec.id, Duration.ofHours(hours)),
            ),
        )
        return when (answer) {
            is IdentityAnswer.Issued -> spec.copy(workerIdentityId = answer.workerIdentityId)
            is IdentityAnswer.Refused -> throw IdentityRefused(answer.code, forCaller(answer))
        }
    }

    private fun issueEnd(sandboxId: String, lifetime: Duration): Instant {
        val now = clock.instant()
        return issueEnds.compute(sandboxId) { _, sent -> sent?.takeIf { it.isAfter(now) } ?: now.plus(lifetime) }!!
    }

    private fun forCaller(refused: IdentityAnswer.Refused): String =
        if (refused.code == SANDBOX_CONFLICT) {
            "blocked: an earlier start with this Idempotency-Key is not finished; send a new Idempotency-Key"
        } else {
            refused.message
        }

    private fun revoke(spec: SandboxSpec) {
        val workerIdentityId = spec.workerIdentityId ?: return
        val port = identity ?: throw WorkerNotRevoked(
            spec.id,
            remedy = "ask the owner of agent-runtime to set the worker identity port, then send the stop again",
        )
        try {
            port.revoke(workerIdentityId)
        } catch (failed: RuntimeException) {
            throw WorkerNotRevoked(spec.id, failed)
        }
    }

    private fun idFor(request: SandboxRequest): String {
        val key = request.requestKey
        if (admission == null || key == null) return ids.next()
        return keyedIds(request.suborg, key).first()
    }

    private fun keyedIds(suborg: String, key: String): List<String> = List(MAX_IDENTITY_ATTEMPTS) { attempt ->
        derivedId(if (attempt == 0) "$suborg/$key" else "attempt-$attempt\n$suborg/$key")
    }

    private fun derivedId(name: String): String = UUID.nameUUIDFromBytes(name.toByteArray()).toString()

    private fun admit(spec: SandboxSpec) {
        val port = admission ?: return
        when (val answer = port.admit(admissionRequestOf(spec, spec.services.mapNotNull { catalog.find(it) }))) {
            Admission.Start -> Unit
            is Admission.Wait -> {
                if (spec.requestKey == null) port.release(spec.id)
                throw SandboxWaiting(answer.reason)
            }
            is Admission.Refused -> throw AdmissionRefused(answer.code, forCaller(answer))
        }
    }

    private fun forCaller(refused: Admission.Refused): String =
        if (refused.code == SHAPE_CONFLICT) {
            "blocked: a start with this Idempotency-Key waits with another shape; " +
                "send the first request again unchanged, or send a new Idempotency-Key"
        } else {
            refused.message
        }

    private fun knownServices(names: List<String>): List<String> {
        names.firstOrNull { catalog.find(it) == null }?.let { throw UnknownService(it, catalog.names) }
        return names.distinct()
    }

    private fun sizeOf(request: SandboxRequest): SandboxSize {
        if (request.preset != null && request.shape != null) {
            throw ShapeRefused(
                ShapeRefusal(
                    ShapeRefusal.PRESET_AND_SHAPE,
                    "blocked: the request has a preset and a shape; send only one of preset and shape",
                ),
            )
        }
        request.preset?.let { name ->
            val preset = shapes.preset(name) ?: throw ShapeRefused(shapes.unknownPreset(name))
            return sizeOf(preset.name, preset.shape)
        }
        request.shape?.let { shape ->
            val size = sizeOf(SHAPE_SIZE_NAME, shape)
            shapes.unapplied(shape, settings.expiry.aliveHours)?.let { throw ShapeRefused(it) }
            return size
        }
        return if (request.live) settings.sizes.live else settings.sizes.standard
    }

    private fun sizeOf(name: String, shape: WorkloadShape): SandboxSize {
        shapes.check(shape)?.let { throw ShapeRefused(it) }
        return SandboxSize(name, shape.vcpu, shape.memoryGiB)
    }

    fun get(id: String, requireVisible: (SandboxView) -> Unit = {}): SandboxView {
        val record = find(id)
        requireVisible(view(record))
        if (record.endedBy == SandboxEnd.EXPIRY && record.state in ENDING) throw SandboxExpired()
        return view(record)
    }

    fun touch(id: String) {
        locked(sandboxLocks, id) { keep(find(id)) { it.copy(lastActiveAt = clock.instant()) } }
    }

    fun stop(id: String): SandboxView = view(end(id, null))

    fun suspend(id: String, version: Int, request: String): Run = locked(sandboxLocks, id) {
        val actions = acting(id)
        if (!settings.suspendEnabled) throw SandboxActionUnavailable(SUSPEND_OFF)
        turn(id, RunState.SUSPENDED, version, request) { actions.suspend(id) }
    }

    fun resume(id: String, version: Int, request: String): Run = locked(sandboxLocks, id) {
        val actions = acting(id)
        turn(id, RunState.RUNNING, version, request) { actions.resume(id) }
    }

    private fun turn(id: String, to: RunState, version: Int, request: String, act: () -> Unit): Run {
        val record = find(id)
        if (record.run.request == request && record.run.state == to) return record.run
        if (record.run.version != version) throw RunStateChanged(id, record.run)
        act()
        return keep(record) { it.copy(run = Run(to, version + 1, request)) }.run
    }

    fun runCommand(id: String, command: String, key: String): CommandResult {
        val actions = locked(sandboxLocks, id) { acting(id) { SandboxActionUnavailable(NO_COMMANDS) } }
        commands.begin(id, key, command)?.let { return it }
        val result = try {
            actions.run(id, command)
        } catch (failed: SandboxActionFailed) {
            if (!failed.mayHaveRun) commands.abandon(id, key)
            throw failed
        } catch (refused: SandboxActionUnavailable) {
            commands.abandon(id, key)
            throw refused
        }
        commands.finish(id, key, result)
        try {
            touch(id)
        } catch (failed: RuntimeException) {
            log.warn("The command ran in the agent sandbox {}, and its time of use is not stored.", id, failed)
        }
        return result
    }

    private fun acting(
        id: String,
        unavailable: () -> SandboxActionUnavailable = { SandboxActionUnavailable() },
    ): SandboxActions {
        val state = find(id).state
        if (state != SandboxState.HELD) throw SandboxNotHeld(id, state)
        return cluster as? SandboxActions ?: throw unavailable()
    }

    internal fun expire(id: String, stillDue: (SandboxRecord) -> Boolean) {
        end(id, SandboxEnd.EXPIRY, stillDue)
    }

    internal fun startedSuborgs(): Set<String> = suborgLocks.keys.toSet()

    internal fun runEnded(id: String): Boolean = cluster.runEnded(id)

    internal fun records(suborg: String): List<SandboxRecord> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .map { merged(it) }

    private fun end(
        id: String,
        cause: SandboxEnd?,
        stillDue: (SandboxRecord) -> Boolean = { true },
    ): SandboxRecord = locked(sandboxLocks, id) {
        val record = find(id)
        when {
            record.state == SandboxState.GONE -> record.also { freePlace(it.spec) }
            stillDue(record) -> archiveAndDelete(record, cause)
            else -> record
        }
    }

    private fun freePlace(spec: SandboxSpec) {
        admission?.release(spec.id)
        locked(suborgLocks, spec.suborg) { pool.refill(spec.suborg) }
    }

    private fun gone(): List<SandboxRecord> = kept.values.filter { it.state == SandboxState.GONE }

    private fun archiveAndDelete(record: SandboxRecord, cause: SandboxEnd?): SandboxRecord {
        val id = record.spec.id
        val state = SandboxTransitions.next(record.state, SandboxEvent.BEGIN_ARCHIVE)
        val archiving = keep(record) {
            it.copy(state = state, endedBy = if (record.state == SandboxState.HELD) cause else it.endedBy)
        }
        cluster.setState(id, state, record.holder)
        val confirmed = when (val result = archive.archive(archiving)) {
            is ArchiveResult.Confirmed -> result
            is ArchiveResult.Failed -> throw ArchiveNotConfirmed(id, result.reason)
        }
        revoke(record.spec)
        cluster.delete(id)
        commands.forget(id)
        val gone = keep(archiving) {
            it.copy(
                state = SandboxTransitions.next(it.state, SandboxEvent.ARCHIVE_CONFIRMED),
                transcriptUrl = confirmed.transcript,
                telemetryUrl = confirmed.telemetry,
            )
        }
        freePlace(record.spec)
        return gone
    }

    fun list(suborg: String): List<SandboxView> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .sortedWith(compareBy<SandboxRecord> { it.startedAt }.thenBy { it.spec.id })
        .map { view(merged(it)) }

    private fun <T> locked(locks: ConcurrentHashMap<String, ReentrantLock>, key: String, block: () -> T): T =
        locks.computeIfAbsent(key) { ReentrantLock() }.withLock(block)

    private fun find(id: String): SandboxRecord = cluster.find(id)?.let { merged(it) }
        ?: kept[id]?.takeIf { it.state == SandboxState.GONE }
        ?: throw SandboxNotFound(id)

    private fun merged(live: SandboxRecord): SandboxRecord = kept[live.spec.id]?.let { over(live, it) } ?: live

    private fun over(live: SandboxRecord, own: SandboxRecord): SandboxRecord =
        if (own.state == SandboxState.GONE) own else live.copy(lastActiveAt = own.lastActiveAt, endedBy = own.endedBy, run = own.run)

    private fun keep(record: SandboxRecord, change: (SandboxRecord) -> SandboxRecord): SandboxRecord {
        val changed = kept.compute(record.spec.id) { _, own ->
            change(own?.let { over(record, it) } ?: record).also(cluster::remember)
        }
        return checkNotNull(changed)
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
        signIn = record.spec.signIn,
        runState = record.run.state,
        runVersion = record.run.version,
    )

    private fun linksOf(spec: SandboxSpec): SandboxLinks = SandboxLinks(
        telemetry = link(settings.links.telemetryBase, spec),
        transcript = link(settings.links.transcriptBase, spec),
    )

    private fun link(base: String, spec: SandboxSpec): String = "${base.trimEnd('/')}/${spec.suborg}/${spec.id}"

    private companion object {
        val ENDING = setOf(SandboxState.ARCHIVING, SandboxState.GONE)
        const val NO_COMMANDS =
            "blocked: this cluster runs no command in an agent sandbox; ask the owner of agent-runtime"
    }
}
