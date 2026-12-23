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

class SandboxService(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
    private val archive: ArchivePort = ArchivePort { ArchiveResult.Failed("no archive adapter is set") },
    pool: WarmPool? = null,
    private val admission: AdmissionPort? = null,
    private val identity: WorkerIdentityPort? = null,
    private val signIns: SignInPort = NoSignIn,
    private val history: ServiceHistory = ServiceHistory(),
    private val prompts: PromptPort = PromptPort { false },
) {
    private val ends = EndRules(settings.expiry)
    private val log = LoggerFactory.getLogger(SandboxService::class.java)
    private val pool = pool ?: WarmPool(cluster, settings, clock, ids, admission)
    private val suborgLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val sandboxLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val kept = ConcurrentHashMap<String, SandboxRecord>()
    private val issueEnds = ConcurrentHashMap<String, Instant>()
    private val waitingMarks = ConcurrentHashMap<String, Boolean>()
    private val signedOut = ConcurrentHashMap.newKeySet<String>()
    private val signOutFailed = ConcurrentHashMap.newKeySet<String>()
    private val toldUnreadable = ConcurrentHashMap.newKeySet<String>()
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
        if (request.requestKey != null && history.hasEnded(request.suborg, request.requestKey)) throw StartEnded()
        requireStartsOn()
        val services = knownServices(request.services)
        val size = sizeOf(request)
        val quota = settings.quotaOf(request.suborg)
        val unreadable = cluster.unreadable()
        val leftOfThisStart = request.requestKey?.let { keyedIds(request.suborg, it) }.orEmpty()
        val counted = existing.count {
            it.spec.suborg == request.suborg && it.state != SandboxState.GONE &&
                !(it.state == SandboxState.HELD && it.spec.id in leftOfThisStart)
        } + unreadable.size
        if (counted >= quota) throw QuotaExceeded(request.suborg, quota, unreadable)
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

    fun suspend(id: String) = locked(sandboxLocks, id) { held(find(id)).suspend(id) }

    fun resume(id: String) = locked(sandboxLocks, id) { held(find(id)).resume(id) }

    fun requireUnmarked(sandbox: SandboxView) {
        if (sandbox.signIn) throw SandboxMarked(sandbox.id)
    }

    fun runCommand(id: String, command: String): CommandResult {
        val actions = locked(sandboxLocks, id) { acting(id) { SandboxActionUnavailable(NO_COMMANDS) } }
        val result = actions.run(id, command)
        try {
            touch(id)
        } catch (failed: RuntimeException) {
            log.warn("The command ran in the agent sandbox {}, and its time of use is not stored.", id, failed)
        }
        return result
    }

    private fun acting(id: String, unavailable: () -> SandboxActionUnavailable): SandboxActions {
        val record = find(id)
        return held(record, unavailable).also { requireUnmarked(view(record)) }
    }

    private fun held(
        record: SandboxRecord,
        unavailable: () -> SandboxActionUnavailable = { SandboxActionUnavailable() },
    ): SandboxActions {
        if (record.state != SandboxState.HELD) throw SandboxNotHeld(record.spec.id, record.state)
        return cluster as? SandboxActions ?: throw unavailable()
    }

    internal fun expire(id: String, stillDue: (SandboxRecord) -> Boolean) {
        end(id, SandboxEnd.EXPIRY, stillDue)
    }

    internal fun startedSuborgs(): Set<String> = suborgLocks.keys + cluster.suborgs()

    internal fun runEnded(id: String): Boolean = cluster.runEnded(id)

    internal fun hasSignedIn(id: String): Boolean = signIns.hasSignedIn(id)

    fun notices(suborg: String, canSee: (holder: String?, sandboxId: String) -> Boolean = { _, _ -> true }): List<Notice> {
        val holders = history.endedOf(suborg).associate { it.id to it.holder } +
            (cluster.list(suborg) + kept.values).associate { it.spec.id to it.holder }
        val unreadable = cluster.unreadable().toSet()
        return history.notices(suborg).filter { it.sandboxId in unreadable || canSee(holders[it.sandboxId], it.sandboxId) }
    }

    fun ended(suborg: String): List<EndedSandbox> = history.endedOf(suborg)

    internal fun finishEnds() = history.pendingEnds().forEach { id ->
        try {
            locked(sandboxLocks, id) { if (cluster.find(id) == null) history.finishEnd(id) }
        } catch (failed: RuntimeException) {
            log.warn("The end of the agent sandbox {} is finished later: {}", id, failed.message, failed)
        }
    }

    internal fun tellUnreadable(suborgs: Collection<String>) {
        cluster.unreadable().filter(toldUnreadable::add).forEach { id ->
            val message = "The service cannot read the record of the agent sandbox $id, so it does not end it. " +
                "End its session in the account settings. Then restore $id.json in the directory of " +
                "agent-runtime.substrate.records; the service log names the cause. Only if the file does not " +
                "parse, delete it and its actor with kubectl-ate."
            suborgs.forEach { history.tell(it, id, message) }
        }
    }

    internal fun archiveAtWarning(id: String) = locked(sandboxLocks, id) {
        if (history.archiveOf(id) == null) {
            when (val result = archive.archive(find(id))) {
                is ArchiveResult.Confirmed -> history.archived(id, result)
                is ArchiveResult.Failed ->
                    log.warn("The archive at the warning of the agent sandbox {} is not confirmed: {}", id, result.reason)
            }
        }
    }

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
        if (record.spec.signIn && id !in signedOut) signOut(record)
        val archiving = keep(record) {
            it.copy(state = state, endedBy = if (record.state == SandboxState.HELD) cause else it.endedBy)
        }
        cluster.setState(id, state, record.holder)
        val archived = archive.archive(archiving)
        if (archived is ArchiveResult.Failed && !(record.spec.signIn && ends.pastLastEnd(record, clock.instant()))) {
            throw ArchiveNotConfirmed(id, archived.reason)
        }
        val confirmed = archived as? ArchiveResult.Confirmed ?: history.archiveOf(id)
        if (record.spec.signIn) {
            val spec = record.spec
            val ended = EndedSandbox(id, spec.suborg, record.holder, spec.lane, clock.instant(), id in signedOut)
            val notice = if (archived is ArchiveResult.Failed) lastEndNotice(id, confirmed) else null
            history.ending(PendingEnd(ended, spec.requestKey, notice))
        }
        revoke(record.spec)
        cluster.delete(id)
        history.finishEnd(id)
        val gone = keep(archiving) {
            it.copy(
                state = SandboxTransitions.next(it.state, SandboxEvent.ARCHIVE_CONFIRMED),
                transcriptUrl = confirmed?.transcript,
                telemetryUrl = confirmed?.telemetry,
            )
        }
        freePlace(record.spec)
        return gone
    }

    private fun signOut(record: SandboxRecord) {
        val id = record.spec.id
        try {
            val signedIn = signIns.hasSignedIn(id) || history.hadSignIn(id)
            if (signedIn) history.sawSignIn(id)
            signIns.signOut(id)
            signedOut += id
            if (signedIn) {
                tell(record, "The agent sandbox $id ends and is signed out. End its session in the account settings.")
            }
        } catch (failed: RuntimeException) {
            val cause = if (failed is NoSignOutAdapter) failed.message else failed.javaClass.simpleName
            log.warn("The sign-out of the agent sandbox {} failed: {}", id, cause)
            if (signOutFailed.add(id)) {
                tell(record, "The sign-out of the agent sandbox $id failed. End its session in the account settings now.")
            }
        }
    }

    private fun lastEndNotice(id: String, early: ArchiveResult.Confirmed?): String {
        val archive = if (early == null) {
            " with no archive."
        } else {
            ". Only its archive from before that end is confirmed."
        }
        return "The agent sandbox $id is deleted at its last end$archive"
    }

    private fun tell(record: SandboxRecord, message: String) =
        history.tell(record.spec.suborg, record.spec.id, message)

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
        if (own.state == SandboxState.GONE) own else live.copy(lastActiveAt = own.lastActiveAt, endedBy = own.endedBy)

    private fun keep(record: SandboxRecord, change: (SandboxRecord) -> SandboxRecord): SandboxRecord {
        val changed = kept.compute(record.spec.id) { _, own -> change(own?.let { over(record, it) } ?: record) }
        return checkNotNull(changed).also(cluster::remember)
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
        endWarning = ends.warning(record, clock.instant(), ::hasSignedIn)?.let {
            if (prompts.isOpen(record.spec.id)) "a prompt is open; $it" else it
        },
        takesNewTickets = ends.takesNewTickets(record, clock.instant()),
        signInEnd = record.takeIf { it.spec.signIn }
            ?.let { "End its session in the account settings by ${ends.lastEnd(it)} in each case." },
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
