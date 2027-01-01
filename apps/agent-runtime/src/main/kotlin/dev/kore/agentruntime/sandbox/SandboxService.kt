package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.SHAPE_CONFLICT
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.GRANTS
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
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
import dev.kore.agentruntime.transcript.TranscriptRoom
import dev.kore.agentruntime.transcript.TranscriptVolume
import dev.kore.agentruntime.undercurrent.SandboxReports
import jakarta.annotation.PreDestroy
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import java.util.concurrent.locks.ReentrantReadWriteLock
import kotlin.concurrent.withLock
import org.slf4j.LoggerFactory

interface SandboxIds {
    fun next(): String
}

data class StartResult(val view: SandboxView, val replayed: Boolean)

private const val SHAPE_SIZE_NAME = "shape"
private const val MAX_IDENTITY_HOURS = 24
private const val MAX_IDENTITY_ATTEMPTS = 8
private const val REVOKE_TRIES_BEFORE_ALARM = 10
private val REVOKE_ALARM_AFTER = Duration.ofHours(1)
private val REFILL_WAIT = Duration.ofSeconds(20)
private const val IDENTITIES_USED_UP =
    "blocked: the worker identities of this Idempotency-Key are used up; send a new Idempotency-Key"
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
    private val signIns: SignInPort = NoSignIn,
    private val history: ServiceHistory = ServiceHistory(),
    private val results: ResultsPort = NoResults,
    private val persons: PersonTerminals = PersonTerminals(LogPersonAudit(), clock),
    private val flags: FlagSource = FlagSource { _, _ -> false },
    private val personClientId: String = "",
    private val personSessions: PersonSessions? = null,
    private val refills: Executor = Executor { Thread.ofVirtual().name("warm-pool-refill").start(it) },
    private val credentialFilter: CredentialFilter = NoFilter,
    private val reports: SandboxReports? = null,
    private val grants: () -> Set<String> = { emptySet() },
    private val transcriptRoom: TranscriptRoom? = null,
    private val transcriptVolume: TranscriptVolume? = null,
) {
    private val ends = EndRules(settings.expiry)
    private val identityLifetime = Duration.ofHours(minOf(settings.expiry.aliveHours, MAX_IDENTITY_HOURS).toLong())
    private val log = LoggerFactory.getLogger(SandboxService::class.java)
    private val pool = pool ?: WarmPool(cluster, settings, clock, ids, admission)
    private val suborgLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val sandboxLocks = ConcurrentHashMap<String, ReentrantLock>()
    private val kept = ConcurrentHashMap<String, SandboxRecord>()
    private val issueEnds = ConcurrentHashMap<String, Instant>()
    private val waitingMarks = ConcurrentHashMap<String, Boolean>()
    private val signOutFailed = ConcurrentHashMap.newKeySet<String>()
    private val signInUnchecked = ConcurrentHashMap.newKeySet<String>()
    private val defects = ConcurrentHashMap<String, RuntimeException>()
    private val refillGate = ReentrantReadWriteLock()

    @Volatile
    private var closing = false
    private val catalog = ServiceCatalog(settings.serviceImageRepository)
    private val shapes = ShapeCheck(settings.shapeLimits)
    private val noArchive = archive === NoArchiveAdapter
    val archiveOrResultsSet: Boolean get() = !noArchive || results !== NoResults
    val filterWired: Boolean get() = credentialFilter !== NoFilter
    val archiveNote: String? = NO_ARCHIVE_NOTE.takeIf { noArchive }

    private fun archiveFor(suborg: String, signIn: Boolean): ArchivePort? = when {
        archive !== NoArchiveAdapter -> archive
        signIn -> null
        else -> transcriptVolume?.storeFor(suborg)
    }

    init {
        archiveNote?.let { log.warn(it) }
    }

    fun start(request: SandboxRequest): SandboxView = startReporting(request).view

    val servesStarts: Boolean get() = cluster.servesStarts

    fun startReporting(
        request: SandboxRequest,
        compareFields: () -> Boolean = { false },
        canSee: (SandboxView) -> Boolean = { true },
        requireStartsOn: () -> Unit = {},
        readFiles: () -> SandboxFiles? = { null },
    ): StartResult =
        locked(suborgLocks, request.suborg) { startLocked(request, compareFields, canSee, requireStartsOn, readFiles) }

    private fun startLocked(
        request: SandboxRequest,
        compareFields: () -> Boolean,
        canSee: (SandboxView) -> Boolean,
        requireStartsOn: () -> Unit,
        readFiles: () -> SandboxFiles?,
    ): StartResult {
        request.requestKey?.let { refuseEnding(request.suborg, it) }
        val existing = cluster.list(request.suborg)
        val repeated = request.requestKey?.let { key ->
            (gone() + existing).firstOrNull { it.spec.suborg == request.suborg && it.spec.requestKey == key }
        }
        if (repeated != null) {
            if (repeated.spec.id in history.pendingEnds()) throw StartEnded()
            if (repeated.spec.signIn != request.signIn) throw SignInChanged()
            if (repeated.spec.signIn && repeated.state == SandboxState.GONE) throw StartEnded()
            val stored = view(repeated)
            if (canSee(stored) && compareFields()) differingField(repeated, request)?.let { throw RequestKeyChanged(it) }
            return StartResult(stored, true)
        }
        requireStartsOn()
        val asked = request.requestKey?.let { "${request.suborg}/$it" }
        if (waitingMarks[asked.orEmpty()] == !request.signIn) throw SignInChanged()
        if (request.requestKey != null && history.hasEnded(request.suborg, request.requestKey)) throw StartEnded()
        if (!request.signIn && noArchive) throw SandboxActionUnavailable(NO_UNMARKED)
        if (request.signIn) {
            if (!cluster.keepsRecords) {
                throw SandboxActionUnavailable(if (noArchive) NO_MARK else "$NO_MARK, or start with signIn false")
            }
            history.damaged()?.let {
                log.warn("No marked agent sandbox starts: {}", it)
                throw SandboxActionUnavailable(DAMAGED_HISTORY)
            }
            request.requestKey?.let { refuseEnded(request.suborg, it) }
        }
        val services = knownServices(request.services)
        val size = sizeOf(request)
        val grant = grantOf(request)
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
            grant = grant,
        )
        val files = readFiles()
        val created = try {
            createAdmitted(spec, request.holder, files)
        } catch (waiting: SandboxWaiting) {
            asked?.let { waitingMarks[it] = request.signIn }
            throw waiting
        }
        asked?.let(waitingMarks::remove)
        reports?.sandboxChanged(created)
        return StartResult(view(created), false)
    }

    private fun refuseEnding(suborg: String, key: String) {
        val ending = history.pendingEnds()
        if (keyedIds(suborg, key).any { it in ending }) throw StartEnded()
    }

    private fun differingField(stored: SandboxRecord, request: SandboxRequest): String? = when {
        stored.spec.lane != request.lane -> "lane"
        stored.spec.product != request.product -> "product"
        stored.spec.idea != request.idea -> "idea"
        stored.holder != request.holder -> "holder"
        sizeDiffers(stored.spec.size, request) -> "size"
        stored.spec.services != request.services.distinct() -> "services"
        stored.spec.grant.orEmpty() != request.shape?.secrets.orEmpty().joinToString() -> "grant"
        else -> null
    }

    private fun sizeDiffers(stored: SandboxSize, request: SandboxRequest): Boolean {
        val shape = request.shape
        return when {
            request.preset != null && shape != null -> true
            request.preset != null -> stored.name != request.preset
            shape != null ->
                stored.name != SHAPE_SIZE_NAME || stored.vcpu != shape.vcpu || stored.memoryGiB != shape.memoryGiB
            else -> stored.name != (if (request.live) settings.sizes.live else settings.sizes.standard).name
        }
    }

    private fun refuseEnded(suborg: String, key: String) {
        val ids = keyedIds(suborg, key)
        val ended = history.endedOf(suborg).any { it.id in ids }
        if (ended || cluster.lost(suborg).any { it.spec.requestKey == key }) throw StartEnded()
    }

    private fun createAdmitted(spec: SandboxSpec, holder: String, files: SandboxFiles?, attempt: Int = 1): SandboxRecord {
        transcriptRoom?.requireRoom(spec)
        admit(spec)
        return try {
            admission.releasingOnFailure(spec.id, cluster) { createIdentified(spec, holder, files) }.also { issueEnds.remove(spec.id) }
        } catch (refused: IdentityRefused) {
            val key = spec.requestKey
            if (admission == null || key == null || refused.code != SANDBOX_ENDED) throw refused
            val free = freeIds(spec.suborg, key)
            if (attempt >= free.size) throw IdentityRefused(refused.code, IDENTITIES_USED_UP)
            createAdmitted(spec.copy(id = free[attempt]), holder, files, attempt + 1)
        }
    }

    private fun createIdentified(spec: SandboxSpec, holder: String, files: SandboxFiles?): SandboxRecord {
        val identified = identify(spec, holder)
        return try {
            if (files == null) cluster.create(identified, holder, clock.instant())
            else cluster.create(identified, holder, clock.instant(), files)
        } catch (failed: RuntimeException) {
            if (cluster.confirmsNone(identified.id, failed)) {
                runCatching { revoke(identified) }.onFailure { failed.addSuppressed(it) }
            }
            throw failed
        }
    }

    private fun identify(spec: SandboxSpec, holder: String): SandboxSpec {
        val port = identity?.takeUnless { spec.signIn && spec.grant == null } ?: return spec
        val answer = port.issue(
            IdentityRequest(
                sandboxId = spec.id,
                suborg = spec.suborg,
                product = spec.product,
                lane = spec.lane,
                idea = spec.idea,
                requestedBy = holder,
                egress = emptyList(),
                secrets = listOfNotNull(spec.grant),
                expiresAt = issueEnd(spec.id, identityLifetime),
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
        return freeIds(request.suborg, key).firstOrNull()
            ?: throw IdentityRefused(SANDBOX_ENDED, IDENTITIES_USED_UP)
    }

    private fun freeIds(suborg: String, key: String): List<String> =
        keyedIds(suborg, key).filterNot { it in history.openRevokes() }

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
            val grantsOn = flags.isOn(GRANTS, request.suborg)
            shapes.unapplied(shape, settings.expiry.aliveHours, grantsOn)?.let { throw ShapeRefused(it) }
            return size
        }
        return if (request.live) settings.sizes.live else settings.sizes.standard
    }

    private fun grantOf(request: SandboxRequest): String? {
        val names = request.shape?.secrets.orEmpty()
        if (names.isEmpty()) return null
        if (names.size > 1) {
            throw ShapeRefused(
                ShapeRefusal(
                    ShapeRefusal.TOO_MANY_GRANTS,
                    "blocked: the shape names ${names.size} grants, and a start holds one grant; " +
                        "send one grant name in secrets, or an empty list",
                ),
            )
        }
        val name = names.single()
        if (name !in grants()) {
            throw ShapeRefused(
                ShapeRefusal(
                    ShapeRefusal.UNKNOWN_GRANT,
                    "blocked: no grant named $name is in sandbox-grants.yaml; " +
                        "send a grant name from that file, or send secrets as an empty list",
                ),
            )
        }
        if (identity == null) {
            throw ShapeRefused(
                ShapeRefusal(
                    ShapeRefusal.NO_IDENTITY_PORT,
                    "blocked: the service has no worker identity port, so a start with a grant creates nothing; " +
                        "ask the owner of agent-runtime to set the worker identity port, " +
                        "or send secrets as an empty list",
                ),
            )
        }
        if (!request.signIn) {
            throw ShapeRefused(
                ShapeRefusal(
                    ShapeRefusal.GRANT_NEEDS_MARK,
                    "blocked: the shape names the grant ${names.joinToString()}, and a start with a grant must be marked " +
                        "for sign-in; send signIn true with the grant, or send secrets as an empty list",
                ),
            )
        }
        return name
    }

    private fun sizeOf(name: String, shape: WorkloadShape): SandboxSize {
        shapes.check(shape)?.let { throw ShapeRefused(it) }
        return SandboxSize(name, shape.vcpu, shape.memoryGiB)
    }

    fun get(id: String, person: Boolean = false, requireVisible: (SandboxView) -> Unit = {}): SandboxView {
        val record = find(id, person)
        requireVisible(view(record))
        if (record.endedBy == SandboxEnd.EXPIRY && record.state in ENDING) throw SandboxExpired(person)
        return view(record)
    }

    fun touch(id: String) {
        locked(sandboxLocks, id) { keep(find(id)) { it.copy(lastActiveAt = clock.instant()) } }
    }

    fun stop(id: String): SandboxView = view(end(id, null))

    fun checkSuspend(id: String) = locked(sandboxLocks, id) {
        val actions = held(find(id))
        if (!settings.suspendEnabled) throw SandboxActionUnavailable(SUSPEND_OFF)
        actions.refuseSuspendIfMarked(id)
    }

    fun checkResume(id: String) = locked(sandboxLocks, id) {
        refuseFaulted(id)
        held(find(id))
    }

    fun suspend(id: String, call: RunCall): RunStatus = locked(sandboxLocks, id) {
        val record = find(id)
        repeatedAnswer(record, call, RunState.SUSPENDED)?.let { return@locked it }
        refuseStale(record, call, "suspend")
        val actions = held(record)
        if (!settings.suspendEnabled) throw SandboxActionUnavailable(SUSPEND_OFF)
        actions.suspend(id)
        moveRun(record, call, RunState.SUSPENDED)
    }

    fun resume(id: String, call: RunCall): RunStatus = locked(sandboxLocks, id) {
        val record = find(id)
        repeatedAnswer(record, call, RunState.RUNNING)?.let { return@locked it }
        refuseStale(record, call, "resume")
        refuseFaulted(id)
        val actions = held(record)
        try {
            actions.resume(id)
        } catch (unlistened: ActorNotListening) {
            val status = moveRun(record, call, RunState.RUNNING, answered = false)
            throw ResumeNotListening(status, unlistened.retry, unlistened.withoutOutput)
        }
        moveRun(record, call, RunState.RUNNING)
    }

    private fun repeatedAnswer(record: SandboxRecord, call: RunCall, target: RunState): RunStatus? {
        if (record.runRequestId != call.requestId) return null
        if (record.runState != target) throw RequestIdReused(record.spec.id, call.requestId)
        return runStatusOf(record)
    }

    private fun refuseStale(record: SandboxRecord, call: RunCall, action: String) {
        if (call.runVersion != record.runVersion) throw RunStateStale(runStatusOf(record), action)
    }

    private fun moveRun(record: SandboxRecord, call: RunCall, target: RunState, answered: Boolean = true): RunStatus {
        val requestId = if (answered) call.requestId else record.runRequestId
        val moved = record.copy(runState = target, runVersion = record.runVersion + 1, runRequestId = requestId)
        cluster.remember(moved)
        kept.compute(record.spec.id) { _, own ->
            (own ?: moved).copy(runState = moved.runState, runVersion = moved.runVersion, runRequestId = moved.runRequestId)
        }
        kept[record.spec.id]?.let { reports?.sandboxChanged(it) }
        return runStatusOf(moved)
    }

    private fun runStatusOf(record: SandboxRecord) = RunStatus(record.spec.id, record.runState, record.runVersion)

    fun requireUnmarked(sandbox: SandboxView) {
        if (sandbox.signIn) throw SandboxMarked(sandbox.id, noArchive)
    }

    fun runCommand(id: String, command: String): CommandResult {
        val actions = locked(sandboxLocks, id) {
            refuseFaulted(id)
            acting(id) { SandboxActionUnavailable(NO_COMMANDS) }
        }
        val result = actions.run(id, command)
        countAsWork(id)
        return result
    }

    fun countAsWork(id: String) {
        try {
            touch(id)
        } catch (failed: SandboxActionFailed) {
            timeNotStored(id, failed)
        } catch (gone: SandboxNotFound) {
            timeNotStored(id, gone)
        }
    }

    private fun timeNotStored(id: String, failed: RuntimeException) {
        log.warn(
            "Work in the agent sandbox {}: its time of use is not stored. Its idle end counts from " +
                "earlier work. To move that end, correct that cause, then use the agent sandbox again. Cause: {}",
            id,
            withoutOutput(failed),
        )
    }

    fun openTerminal(id: String, name: String, key: String, rows: Int, cols: Int): SandboxTerminal {
        val actions = locked(sandboxLocks, id) {
            refuseFaulted(id)
            acting(id) { SandboxActionUnavailable(NO_TERMINALS) }
        }
        val terminal = actions.terminal(id, name, key, rows, cols)
        runCatching { touch(id) }.onFailure { terminal.close() }.getOrThrow()
        return terminal
    }

    fun openPersonTerminal(
        id: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        session: String = "",
    ): SandboxTerminal =
        locked(sandboxLocks, id) {
            refuseFaulted(id, person = true)
            val record = find(id, person = true)
            if (!view(record).signIn) throw NotMarkedForAPerson(id)
            val actions = held(record, person = true) { SandboxActionUnavailable(NO_TERMINALS) }
            persons.open(id, session) {
                countAsWork(id)
                actions.terminal(id, name, key, rows, cols, person = true)
            }
        }

    fun closePersonTerminals() {
        persons.closeStale(::admitsThePerson)
        personSessions?.let { sessions -> persons.closeEnded { id, session -> sessionEnded(sessions, id, session) } }
    }

    private fun sessionEnded(sessions: PersonSessions, id: String, session: String): Boolean = try {
        val ended = !sessions.isActive(session)
        if (ended) {
            log.warn(
                "Closed the terminal of the person in the agent sandbox {}: the session of the person has ended. " +
                    "The person signs in again, then attaches again.",
                id,
            )
        }
        ended
    } catch (unknown: RuntimeException) {
        log.warn(
            "Closed the terminal of the person in the agent sandbox {}: the service could not check the session " +
                "of the person: {}. Correct that cause, then attach again.",
            id,
            withoutOutput(unknown),
        )
        true
    }

    private fun admitsThePerson(id: String): Boolean = personFlagHolds(id) && holdsAMarkedSandbox(id)

    private fun personFlagHolds(id: String): Boolean = try {
        flags.isOn(CALLER_TOKENS, personClientId).also { on ->
            if (!on) {
                log.warn(
                    "Closed the terminal of the person in the agent sandbox {}: the flag {} is off for the client " +
                        "of the person. Turn the flag on for that client, then attach again.",
                    id,
                    CALLER_TOKENS,
                )
            }
        }
    } catch (unreadable: RuntimeException) {
        log.warn(
            "Closed the terminal of the person in the agent sandbox {}: the service could not read the flag {}: {}. " +
                "Correct that cause, then attach again.",
            id,
            CALLER_TOKENS,
            withoutOutput(unreadable),
        )
        logDefect(id, unreadable)
        false
    }

    private fun holdsAMarkedSandbox(id: String): Boolean = try {
        val record = find(id)
        record.state == SandboxState.HELD && view(record).signIn
    } catch (gone: SandboxNotFound) {
        false
    } catch (unreadable: RuntimeException) {
        log.warn(
            "Closed the terminal of the person: the service could not read the agent sandbox {}: {}. " +
                "Correct that cause, then attach again.",
            id,
            withoutOutput(unreadable),
        )
        logDefect(id, unreadable)
        false
    }

    @PreDestroy
    fun stopPersonTerminals() = persons.closeAll()

    private fun acting(id: String, unavailable: () -> SandboxActionUnavailable): SandboxActions {
        val record = find(id)
        return held(record, unavailable = unavailable).also { requireUnmarked(view(record)) }
    }

    private fun held(
        record: SandboxRecord,
        person: Boolean = false,
        unavailable: () -> SandboxActionUnavailable = { SandboxActionUnavailable() },
    ): SandboxActions {
        if (record.state != SandboxState.HELD) throw SandboxNotHeld(record.spec.id, record.state, person)
        return cluster as? SandboxActions ?: throw unavailable()
    }

    internal fun expire(id: String, stillDue: (SandboxRecord) -> Boolean) {
        end(id, SandboxEnd.EXPIRY, stillDue)
    }

    internal fun startedSuborgs(): Set<String> = suborgLocks.keys + cluster.suborgs()

    internal fun runEnded(id: String): Boolean = cluster.runEnded(id)

    internal fun endIsPending(id: String): Boolean = id in history.pendingEnds()

    internal fun hasSignedIn(id: String): Boolean = mayHaveSignedIn(id)

    fun notices(suborg: String, canSee: (holder: String?, sandboxId: String) -> Boolean = { _, _ -> true }): List<Notice> {
        val holders = history.endedOf(suborg).associate { it.id to it.holder } +
            (cluster.list(suborg) + kept.values).associate { it.spec.id to it.holder }
        val unreadable = cluster.unreadable().toSet()
        return history.notices(suborg).filter { it.sandboxId in unreadable || canSee(holders[it.sandboxId], it.sandboxId) }
    }

    fun ended(suborg: String): List<EndedSandbox> = history.endedOf(suborg)

    internal fun finishEnds() {
        eachOne(history.pendingEnds()) { id ->
            try {
                if (locked(sandboxLocks, id) { finishEnd(id) }) {
                    kept[id]?.let { freePlace(it.spec) } ?: admission?.release(id)
                }
            } catch (failed: SandboxActionFailed) {
                finishedLater(id, failed)
                if (history.endedAtOnce(id)) notDeleted(id, failed.withoutOutput)
            }
        }
        eachOne(history.pendingTranscriptEnds()) { id -> locked(sandboxLocks, id) { completeTranscriptEnd(id) } }
    }

    private fun completeTranscriptEnd(id: String) {
        if (cluster.find(id) == null) history.finishTranscriptEnd(id)
    }

    private fun <T> eachOne(all: Iterable<T>, run: (T) -> Unit) {
        val defects = all.mapNotNull {
            try {
                run(it)
                null
            } catch (defect: RuntimeException) {
                defect
            }
        }
        defects.firstOrNull()?.let { first ->
            defects.drop(1).forEach(first::addSuppressed)
            throw first
        }
    }

    private fun finishEnd(id: String): Boolean {
        val live = cluster.find(id)
        if (live?.state == SandboxState.ARCHIVING) return false
        live?.let { signOutAgain(merged(it)) }
        cluster.delete(id)
        history.pendingEnd(id)?.let { recordTranscriptEnd(it) }
        history.finishEnd(id)
        kept[id]?.let { record -> keep(record) { it.copy(state = SandboxState.GONE) } }
        return true
    }

    private fun signOutAgain(record: SandboxRecord) {
        val id = record.spec.id
        signOut(record)
        history.signOutResult(id, history.wasSignedOut(id), id in signInUnchecked, id in signOutFailed)
    }

    internal fun endLost(suborg: String) = locked(suborgLocks, suborg) {
        eachOne(cluster.lost(suborg)) { candidate ->
            val id = candidate.spec.id
            try {
                locked(sandboxLocks, id) {
                    stillLost(suborg, id)?.let {
                        if (neverRan(it)) {
                            reports?.sandboxChanged(it.copy(state = SandboxState.GONE))
                            drop(it)
                        } else {
                            endAtOnce(merged(it), EndReason.LOST)
                        }
                    }
                }
            } catch (failed: SandboxActionFailed) {
                finishedLater(id, failed)
            }
        }
    }

    private fun stillLost(suborg: String, id: String): SandboxRecord? =
        if (id in history.pendingEnds()) null else cluster.lost(suborg).firstOrNull { it.spec.id == id }

    private fun neverRan(record: SandboxRecord): Boolean = record.unfinished && !mayHaveSignedIn(record.spec.id)

    private fun drop(record: SandboxRecord) {
        revokeOrKeep(record)
        cluster.delete(record.spec.id)
        admission?.release(record.spec.id)
    }

    internal fun endFaulted(suborg: String, id: String): Boolean = locked(suborgLocks, suborg) {
        locked(sandboxLocks, id) {
            val record = cluster.find(id)?.takeIf { it.spec.signIn } ?: return@locked false
            val fault = cluster.fault(id) ?: return@locked false
            val signIn = if (record.unfinished) signInMade(id) else true
            if (signIn == false) {
                reports?.sandboxChanged(record.copy(state = SandboxState.GONE))
                drop(record)
                return@locked true
            }
            when (fault) {
                ActorFault.SUSPENDED -> alarm(record)
                ActorFault.CRASHED -> tell(record, NoticeKind.CrashedAndDeleted)
            }
            val reason = when (fault) {
                ActorFault.SUSPENDED -> EndReason.SUSPENDED
                ActorFault.CRASHED -> EndReason.CRASHED
            }
            try {
                endAtOnce(merged(record), reason)
            } catch (failed: SandboxActionFailed) {
                notDeleted(id, failed.withoutOutput)
            }
            true
        }
    }

    private fun notDeleted(id: String, remedy: String) {
        log.error("ALARM: the marked agent sandbox {} is not deleted. The next sweep tries again. {}", id, remedy)
    }

    private fun refuseFaulted(id: String, person: Boolean = false) {
        val record = cluster.find(id)?.takeIf { it.spec.signIn } ?: return
        val afterTheSweep = "The service deletes it at the next sweep" + if (person) {
            ". The agent client that holds it $NEW_MARKED_SANDBOX"
        } else {
            "; then start a new one with a new key."
        }
        if (id in history.pendingEnds()) {
            throw SandboxActionUnavailable(
                "blocked: the end of the agent sandbox $id has started, so it runs nothing. $afterTheSweep",
            )
        }
        val faulted = cluster.fault(id) != null
        if (record.unfinished) {
            val notFinished = "blocked: the start of the agent sandbox $id did not finish"
            val sendAgain = if (person) {
                "The agent client that holds it sends the start again with its Idempotency-Key. Then attach again."
            } else {
                "Send the start again with its Idempotency-Key, or stop it."
            }
            throw SandboxActionUnavailable(
                if (faulted) {
                    "$notFinished and it does not run, so it runs nothing. $afterTheSweep"
                } else {
                    "$notFinished, so it runs nothing. $sendAgain"
                },
            )
        }
        if (faulted) {
            throw SandboxActionUnavailable(
                "blocked: the agent sandbox $id crashed or was suspended, so it runs nothing. $afterTheSweep",
            )
        }
    }

    private fun alarm(record: SandboxRecord) {
        log.error(
            "ALARM: Substrate suspended the marked agent sandbox {}. A snapshot can hold its memory. The service " +
                "deletes its actor now; end its session in the account settings.",
            record.spec.id,
        )
        tell(record, NoticeKind.SuspendedAndDeleted)
    }

    private fun endAtOnce(record: SandboxRecord, reason: EndReason) {
        val spec = record.spec
        val id = spec.id
        persons.close(id)
        signOut(record)
        revokeOrKeep(record)
        val signed = history.wasSignedOut(id)
        val endedAt = clock.instant()
        val ended = EndedSandbox(id, spec.suborg, record.holder, spec.lane, endedAt, signed, reason)
        val lastEnd = LastEnd.NO_ADAPTER_UNREAD.takeIf { noArchive && reason == EndReason.LOST }
        history.ending(
            PendingEnd(
                ended,
                spec.requestKey,
                lastEnd,
                id in signInUnchecked,
                id in signOutFailed,
                causeOf(reason),
                transcriptMark(spec),
            ),
        )
        reports?.sandboxChanged(record.copy(state = SandboxState.GONE))
        cluster.delete(id)
        if (flags.isOn(TRANSCRIPT_VOLUME, spec.suborg)) {
            history.transcriptEnded(id, spec.suborg, endedAt, spec.signIn)
        }
        history.finishEnd(id)
        kept.remove(id)
        admission?.release(id)
    }

    private fun causeOf(reason: EndReason): EndCause = when (reason) {
        EndReason.CRASHED -> EndCause.CRASHED
        EndReason.SUSPENDED -> EndCause.SUSPENDED
        EndReason.LOST -> EndCause.LOST
    }

    private fun transcriptMark(spec: SandboxSpec): Boolean? =
        spec.signIn.takeIf { flags.isOn(TRANSCRIPT_VOLUME, spec.suborg) }

    private fun recordTranscriptEnd(end: PendingEnd) {
        val marked = end.marked ?: return
        if (flags.isOn(TRANSCRIPT_VOLUME, end.ended.suborg)) {
            history.transcriptEnded(end.ended.id, end.ended.suborg, end.ended.endedAt, marked)
        }
    }

    private fun finishedLater(id: String, failed: RuntimeException) {
        log.warn("The end of the agent sandbox {} is finished later: {}", id, withoutOutput(failed))
    }

    internal fun tellUnreadable(suborgs: Collection<String>) {
        val unreadable = cluster.unreadable()
        history.overUnless(NoticeKind.UnreadableRecord, unreadable)
        unreadable.forEach { id ->
            suborgs.forEach { history.tell(it, id, NoticeKind.UnreadableRecord) }
        }
    }

    internal fun archiveAtWarning(id: String) = locked(sandboxLocks, id) {
        val record = find(id)
        if (record.earlyArchive == null) {
            val result = archiveFor(record.spec.suborg, record.spec.signIn)?.archive(record) ?: ArchiveResult.NotSet
            when (result) {
                is ArchiveResult.Confirmed -> keep(record) { it.copy(earlyArchive = result) }
                is ArchiveResult.Failed ->
                    log.warn(
                        "The archive at the warning of the agent sandbox {} is not confirmed, because {}. " +
                            "The next sweep tries again. Check the archive store.",
                        id,
                        archiveCause(result),
                    )
                ArchiveResult.NotSet -> Unit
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
    ): SandboxRecord {
        val after = locked(sandboxLocks, id) {
            val record = find(id)
            when {
                record.state == SandboxState.GONE -> record.also { persons.close(id) }
                stillDue(record) -> {
                    persons.close(id)
                    archiveAndDelete(record, cause)
                }
                else -> record
            }
        }
        if (after.state == SandboxState.GONE) freePlace(after.spec)
        return after
    }

    private fun freePlace(spec: SandboxSpec) {
        admission?.release(spec.id)
        if (!noArchive && settings.warmPool > 0) refills.execute { refill(spec.suborg) }
    }

    private fun refill(suborg: String) {
        refillGate.readLock().withLock {
            if (closing) return
            try {
                locked(suborgLocks, suborg) { pool.refill(suborg) }
            } catch (failed: RuntimeException) {
                log.warn(
                    "The warm pool of the suborg {} is not filled again: {}. Check that a worker has room. The next " +
                        "stop or end of an agent sandbox tries again.",
                    suborg,
                    withoutOutput(failed),
                )
                if (isDefect(failed)) {
                    log.error(
                        "A defect in the service, at the refill of the warm pool of the suborg {}. Correct the code " +
                            "at the stack below.",
                        suborg,
                        Trace(failed),
                    )
                }
            }
        }
    }

    @PreDestroy
    fun stopRefills() {
        closing = true
        if (refillGate.writeLock().tryLock(REFILL_WAIT.toSeconds(), TimeUnit.SECONDS)) {
            refillGate.writeLock().unlock()
        } else {
            log.warn(
                "A refill of the warm pool still runs after {} seconds, and the service stops now. After the " +
                    "start, list the agent sandboxes and stop a warm one that does not answer.",
                REFILL_WAIT.toSeconds(),
            )
        }
    }

    private fun gone(): List<SandboxRecord> = kept.values.filter { it.state == SandboxState.GONE }

    private fun archiveAndDelete(record: SandboxRecord, cause: SandboxEnd?): SandboxRecord {
        val id = record.spec.id
        val unarchivable = record.spec.signIn && archiveFor(record.spec.suborg, true) == null
        val read = unarchivable && readLastResults(id)
        val state = SandboxTransitions.next(record.state, SandboxEvent.BEGIN_ARCHIVE)
        if (record.spec.signIn) signOut(record)
        val change = { it: SandboxRecord ->
            it.copy(state = state, endedBy = if (record.state == SandboxState.HELD) cause else it.endedBy)
        }
        val archiving = try {
            keep(record, change).also { cluster.setState(id, state, record.holder) }
        } catch (failed: SandboxActionFailed) {
            if (!unarchivable) throw failed
            log.warn("The agent sandbox {} ends although its state is not stored: {}", id, failed.withoutOutput)
            change(record)
        }
        if (unarchivable) {
            revokeOrKeep(record)
            return delete(record, archiving, null, if (read) LastEnd.NO_ADAPTER else LastEnd.NO_ADAPTER_UNREAD)
        }
        val archived = archiveFor(record.spec.suborg, record.spec.signIn)?.archive(archiving) ?: ArchiveResult.NotSet
        val lastDay = record.spec.signIn && ends.pastLastEnd(record, clock.instant())
        if (archived !is ArchiveResult.Confirmed && !lastDay) {
            throw ArchiveNotConfirmed(id, archiveCause(archived))
        }
        val confirmed = archived as? ArchiveResult.Confirmed ?: record.earlyArchive
        if (record.spec.signIn) revokeOrKeep(record) else revoke(record.spec)
        val lastEnd = if (archived is ArchiveResult.Confirmed) null else lastEndOf(confirmed)
        return delete(record, archiving, confirmed, lastEnd)
    }

    private fun readLastResults(id: String): Boolean = try {
        cluster.fault(id) == null && results.readLast(id)
    } catch (failed: RuntimeException) {
        log.warn("The last read of the agent sandbox {} failed: {}", id, withoutOutput(failed))
        logDefect(id, failed)
        false
    }

    private fun revokeOrKeep(record: SandboxRecord) {
        val spec = record.spec
        try {
            revoke(spec)
        } catch (unrevoked: WorkerNotRevoked) {
            log.warn("The agent sandbox {} is deleted with its worker identity not revoked yet.", spec.id)
            val identityId = checkNotNull(spec.workerIdentityId)
            val endsAt = record.startedAt.plus(identityLifetime)
            history.keepRevoke(spec.id, OpenRevoke(spec.suborg, identityId, endsAt, clock.instant()))
        }
    }

    internal fun retryRevokes() = history.openRevokes().forEach { (id, open) ->
        if (!clock.instant().isBefore(open.endsAt)) {
            history.closeRevoke(id, NoticeKind.IdentityEnded(open.endsAt))
        } else if (revoked(id, open.workerIdentityId)) {
            history.closeRevoke(id, NoticeKind.IdentityRevoked)
        } else {
            history.revokeFailed(id)?.let { alarmWhenLate(id, it) }
        }
    }

    private fun alarmWhenLate(id: String, open: OpenRevoke) {
        val late = !clock.instant().isBefore(open.since.plus(REVOKE_ALARM_AFTER))
        if (late || open.tries >= REVOKE_TRIES_BEFORE_ALARM) {
            log.error(
                "ALARM: the worker identity of the ended agent sandbox {} is still not revoked. The service " +
                    "tries again at each sweep until the identity ends at {}. Ask the owner of identity to revoke it.",
                id,
                open.endsAt,
            )
        }
    }

    private fun revoked(id: String, workerIdentityId: String): Boolean {
        val port = identity ?: return false
        return try {
            port.revoke(workerIdentityId)
            true
        } catch (failed: RuntimeException) {
            log.warn("The worker identity of {} is not revoked yet: {}", id, withoutOutput(failed), Trace(failed))
            false
        }
    }

    private fun delete(
        record: SandboxRecord,
        archiving: SandboxRecord,
        confirmed: ArchiveResult.Confirmed?,
        lastEnd: LastEnd?,
    ): SandboxRecord {
        val id = record.spec.id
        val spec = record.spec
        val endedAt = clock.instant()
        val volume = flags.isOn(TRANSCRIPT_VOLUME, spec.suborg)
        if (record.spec.signIn) {
            val signed = history.wasSignedOut(id)
            val ended = EndedSandbox(id, spec.suborg, record.holder, spec.lane, endedAt, signed)
            val expired = archiving.endedBy == SandboxEnd.EXPIRY
            val cause = if (expired) ends.cause(record, endedAt) else EndCause.STOPPED
            history.ending(
                PendingEnd(
                    ended,
                    spec.requestKey,
                    lastEnd,
                    id in signInUnchecked,
                    id in signOutFailed,
                    cause,
                    transcriptMark(spec),
                ),
            )
        }
        if (volume) history.transcriptEnding(id, spec.suborg, endedAt, spec.signIn)
        cluster.delete(id)
        if (volume) history.transcriptEnded(id, spec.suborg, endedAt, spec.signIn)
        history.finishEnd(id)
        val gone = keep(archiving) {
            it.copy(
                state = SandboxTransitions.next(it.state, SandboxEvent.ARCHIVE_CONFIRMED),
                transcriptUrl = confirmed?.transcript,
                telemetryUrl = confirmed?.telemetry,
            )
        }
        return gone
    }

    private fun signOut(record: SandboxRecord) {
        val id = record.spec.id
        val signIn = signInMade(id)
        try {
            if (signIns.signOut(id)) {
                history.provenSignOut(id, true)
            } else if (signIn == true && !history.wasSignedOut(id)) {
                throw SandboxSignInFailed(
                    "The credential file of the agent sandbox $id is gone after a sign-in, and no sign-out is proven. " +
                        "End its session in the account settings.",
                )
            }
            signOutFailed -= id
            signInUnchecked -= id
            if (history.wasSignedOut(id)) tell(record, NoticeKind.SignedOut)
        } catch (failed: RuntimeException) {
            history.provenSignOut(id, false)
            signOutFailed += id
            log.warn("The sign-out of the agent sandbox {} failed: {}", id, withoutOutput(failed))
            logDefect(id, failed)
            if (signIn == null) signInUnchecked += id else signInUnchecked -= id
            tell(record, if (signIn == null) NoticeKind.SignInUnchecked else NoticeKind.SignOutFailed)
        }
    }

    private fun mayHaveSignedIn(id: String): Boolean = signInMade(id) != false

    private fun signInMade(id: String): Boolean? = try {
        val seen = history.hadSignIn(id) || signIns.hasSignedIn(id)
        if (seen) history.sawSignIn(id)
        seen
    } catch (unknown: RuntimeException) {
        log.warn(
            "The service cannot tell if a sign-in was made in the agent sandbox {}, so it takes it as made: {}",
            id,
            withoutOutput(unknown),
        )
        logDefect(id, unknown)
        null
    }

    private fun logDefect(id: String, failed: RuntimeException) {
        if (!isDefect(failed)) return
        log.error(
            "A defect in the service, at the agent sandbox {}. The step counts as failed. Correct the code at " +
                "the stack below.",
            id,
            Trace(failed),
        )
        defects[id] = failed
    }

    internal fun takeDefects(): List<RuntimeException> = defects.keys.toList().mapNotNull { defects.remove(it) }

    private fun lastEndOf(early: ArchiveResult.Confirmed?): LastEnd =
        if (early == null) LastEnd.NO_ARCHIVE else LastEnd.EARLY_ARCHIVE

    private fun tell(record: SandboxRecord, kind: NoticeKind) = history.tell(record.spec.suborg, record.spec.id, kind)

    fun list(suborg: String): List<SandboxView> = cluster.list(suborg)
        .filter { it.spec.suborg == suborg }
        .sortedWith(compareBy<SandboxRecord> { it.startedAt }.thenBy { it.spec.id })
        .map { view(merged(it)) }

    private fun <T> locked(locks: ConcurrentHashMap<String, ReentrantLock>, key: String, block: () -> T): T =
        locks.computeIfAbsent(key) { ReentrantLock() }.withLock(block)

    private fun find(id: String, person: Boolean = false): SandboxRecord = cluster.find(id)?.let { merged(it) }
        ?: kept[id]?.takeIf { it.state == SandboxState.GONE }
        ?: throw SandboxNotFound(id, person)

    private fun merged(live: SandboxRecord): SandboxRecord = kept[live.spec.id]?.let { over(live, it) } ?: live

    private fun over(live: SandboxRecord, own: SandboxRecord): SandboxRecord =
        if (own.state == SandboxState.GONE) {
            own
        } else {
            live.copy(
                lastActiveAt = own.lastActiveAt,
                endedBy = own.endedBy,
                earlyArchive = own.earlyArchive,
                runState = own.runState,
                runVersion = own.runVersion,
                runRequestId = own.runRequestId,
            )
        }

    private fun keep(record: SandboxRecord, change: (SandboxRecord) -> SandboxRecord): SandboxRecord {
        val changed = kept.compute(record.spec.id) { _, own -> change(own?.let { over(record, it) } ?: record) }
        return checkNotNull(changed).also(cluster::remember).also { reports?.sandboxChanged(it) }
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
        endWarning = ends.warning(record, clock.instant(), ::hasSignedIn),
        takesNewTickets = ends.takesNewTickets(record, clock.instant()),
        signInEnd = record.takeIf { it.spec.signIn }
            ?.let { "End its session in the account settings by ${ends.lastEnd(it)} in each case." },
        archiveNote = archiveNote?.takeIf { record.spec.signIn },
        runState = record.runState,
        runVersion = record.runVersion,
    )

    private fun linksOf(spec: SandboxSpec): SandboxLinks = SandboxLinks(
        telemetry = link(settings.links.telemetryBase, spec),
        transcript = link(settings.links.transcriptBase, spec),
    )

    private fun link(base: String, spec: SandboxSpec): String = "${base.trimEnd('/')}/${spec.suborg}/${spec.id}"

    private companion object {
        val ENDING = setOf(SandboxState.ARCHIVING, SandboxState.GONE)
        const val DAMAGED_HISTORY =
            "blocked: the history of the marked agent sandboxes of this service is damaged, so it starts no " +
                "marked one. Ask the owner of the service to repair it; the service log names the file."
        const val NO_MARK =
            "blocked: this service cannot start an agent sandbox that is marked for sign-in, because it does " +
                "not keep records through a restart; ask the owner of agent-runtime to run it on Agent Substrate"
        const val NO_ARCHIVE_NOTE =
            "No archive adapter is set, so no transcript is kept, and an agent sandbox with no mark does not start."
        const val NO_UNMARKED =
            "blocked: no archive adapter is set, so an agent sandbox with no mark could not end; ask the owner of " +
                "agent-runtime to set an archive adapter."
        const val NO_COMMANDS =
            "blocked: this cluster runs no command in an agent sandbox; ask the owner of agent-runtime"
    }
}
