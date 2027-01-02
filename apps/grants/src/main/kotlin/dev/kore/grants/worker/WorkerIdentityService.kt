package dev.kore.grants.worker

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

private val MAX_LIFETIME: Duration = Duration.ofHours(24)

private val WORKER_IDENTITY_ID_FORM =
    Regex("wid-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

enum class WorkerIdentityState { ACTIVE, REVOKED, EXPIRED }

enum class RefusalCode(val status: Int, val retryable: Boolean = false) {
    NO_VALID_TOKEN(401),
    KEY_SET_UNREACHABLE(503, retryable = true),
    APPROVALS_OUT_OF_DATE(503, retryable = true),
    CALLER_NOT_LISTED(403),
    READER_NOT_LISTED(403),
    BODY_NOT_THE_CALLER(403),
    INVALID_SANDBOX_ID(400),
    INVALID_EXPIRY(400),
    SANDBOX_ENDED(409),
    SANDBOX_CONFLICT(409),
    GRANT_NOT_APPROVED(422),
}

class WorkerIdentityRefused(val code: RefusalCode, message: String) : RuntimeException(message)

data class SuborgApprovals(val egress: Set<String> = emptySet(), val secrets: Set<String> = emptySet())

interface WorkerClient {
    val azp: String
}

data class WorkerReader(override val azp: String) : WorkerClient

data class WorkerIdentityRequest(
    val sandboxId: String,
    val suborg: String,
    val product: String,
    val lane: String,
    val idea: String,
    val requestedBy: String,
    val role: String? = null,
    val egress: Set<String>,
    val secrets: Set<String>,
    val expiresAt: Instant,
)

data class WorkerIdentity(
    val workerIdentityId: String,
    val request: WorkerIdentityRequest,
    val issuedAt: Instant,
    val issuedByGeneration: Long,
    val revokedAt: Instant? = null,
)

data class WorkerIdentityView(val identity: WorkerIdentity, val state: WorkerIdentityState)

data class IssueOutcome(val identity: WorkerIdentity, val created: Boolean)

class WorkerIdentityService(
    private val clock: Clock,
    private val approvals: () -> Map<String, SuborgApprovals>,
    private val issuingClients: Set<String>,
    private val newId: () -> String,
    private val log: (String) -> Unit,
    private val generation: Long,
    private val store: WorkerIdentityStore = InMemoryWorkerIdentityStore(),
    private val sandboxReadingClients: Set<String> = emptySet(),
) {
    @Synchronized
    fun issue(caller: WorkerCaller, submitted: WorkerIdentityRequest): IssueOutcome {
        refuseBadSandboxId(caller, submitted.sandboxId)
        if (caller.azp !in issuingClients) {
            refuse(
                caller,
                "sandboxId=${submitted.sandboxId}",
                RefusalCode.CALLER_NOT_LISTED,
                "The client `${caller.azp}` is not on the list of clients that may issue a worker identity.",
            )
        }
        if (submitted.requestedBy != caller.azp || submitted.suborg != caller.suborg) {
            refuse(
                caller,
                "sandboxId=${submitted.sandboxId}",
                RefusalCode.BODY_NOT_THE_CALLER,
                "The body names the requester `${submitted.requestedBy}` in the suborg `${submitted.suborg}`, " +
                    "but the token of this call is the client `${caller.azp}` in the suborg `${caller.suborg}`.",
            )
        }
        val request = submitted.copy(expiresAt = submitted.expiresAt.truncatedTo(ChronoUnit.MICROS))
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        store.findBySandbox(request.sandboxId)?.let { found ->
            if (found.request.suborg != request.suborg) {
                refuse(
                    caller,
                    "sandboxId=${request.sandboxId}",
                    RefusalCode.SANDBOX_CONFLICT,
                    "Sandbox `${request.sandboxId}` is already held by another worker identity. Use a new sandbox id.",
                )
            }
            val existing = settle(caller, found, now)
            val id = existing.workerIdentityId
            val state = stateOf(existing, now)
            if (state != WorkerIdentityState.ACTIVE) {
                refuse(
                    caller,
                    "sandboxId=${request.sandboxId}",
                    RefusalCode.SANDBOX_ENDED,
                    "Sandbox `${request.sandboxId}` has a worker identity that is ${state.name.lowercase()}. " +
                        "An ended sandbox gets no new identity. Start a sandbox with a new sandbox id.",
                )
            }
            if (existing.request != request) {
                refuse(
                    caller,
                    "sandboxId=${request.sandboxId}",
                    RefusalCode.SANDBOX_CONFLICT,
                    "Sandbox `${request.sandboxId}` already has a worker identity for a different body. " +
                        "Send the same body as the first request, or use a new sandbox id.",
                )
            }
            log("worker identity repeated workerIdentityId=$id sandboxId=${request.sandboxId} azp=${caller.azp}")
            return IssueOutcome(existing, created = false)
        }

        if (!request.expiresAt.isAfter(now) || request.expiresAt.isAfter(now.plus(MAX_LIFETIME))) {
            refuse(
                caller,
                "sandboxId=${request.sandboxId}",
                RefusalCode.INVALID_EXPIRY,
                "The end time `${request.expiresAt}` is outside the allowed window. It must be after now (`$now`) " +
                    "and at most 24 hours after now. Send an `expiresAt` inside that window.",
            )
        }

        unapprovedName(request)?.let { (kind, name) ->
            refuse(
                caller,
                "sandboxId=${request.sandboxId}",
                RefusalCode.GRANT_NOT_APPROVED,
                "The $kind name `$name` is not approved for the suborg `${request.suborg}`. The whole request " +
                    "was refused, so no name was granted. Ask a person to approve it in the setting " +
                    "`grants.worker-identity.approved.${request.suborg}.$kind`.",
            )
        }

        val identity = WorkerIdentity(newId(), request, issuedAt = now, issuedByGeneration = generation)
        if (!store.insertIfNoSandbox(identity)) return issue(caller, submitted)
        log("worker identity issued workerIdentityId=${identity.workerIdentityId} sandboxId=${request.sandboxId} azp=${caller.azp}")
        return IssueOutcome(identity, created = true)
    }

    @Synchronized
    fun read(caller: WorkerCaller, workerIdentityId: String): WorkerIdentityView? {
        val found = store.findById(workerIdentityId) ?: return null
        if (hiddenFrom(caller, found)) return null
        val now = clock.instant()
        val identity = settle(caller, found, now)
        return WorkerIdentityView(identity, stateOf(identity, now))
    }

    @Synchronized
    fun readBySandbox(reader: WorkerReader, sandboxId: String): WorkerIdentityView? {
        if (reader.azp !in sandboxReadingClients) {
            refuse(
                reader,
                "sandbox lookup",
                RefusalCode.READER_NOT_LISTED,
                "The client `${reader.azp}` is not on the list of clients that may read a worker identity by sandbox id. " +
                    "Only a client on `grants.worker-identity.sandbox-reading-clients` may read one.",
            )
        }
        refuseBadSandboxId(reader, sandboxId)
        val found = store.findBySandbox(sandboxId)
        if (found == null) {
            log("worker identity read by sandbox answered unknown sandboxId=$sandboxId azp=${reader.azp}")
            return null
        }
        val now = clock.instant()
        val identity = settle(reader, found, now)
        log(
            "worker identity read by sandbox sandboxId=$sandboxId workerIdentityId=${identity.workerIdentityId} " +
                "suborg=${identity.request.suborg} azp=${reader.azp}",
        )
        return WorkerIdentityView(identity, stateOf(identity, now))
    }

    @Synchronized
    fun revoke(caller: WorkerCaller, workerIdentityId: String) {
        if (caller.azp !in issuingClients) {
            refuse(
                caller,
                "workerIdentityId=${shownId(workerIdentityId)}",
                RefusalCode.CALLER_NOT_LISTED,
                "The client `${caller.azp}` is not on the list of clients that may revoke a worker identity.",
            )
        }
        val identity = store.findById(workerIdentityId) ?: return
        if (hiddenFrom(caller, identity)) return
        store.revoke(workerIdentityId, clock.instant().truncatedTo(ChronoUnit.MICROS))
        log("worker identity revoked workerIdentityId=$workerIdentityId sandboxId=${identity.request.sandboxId} azp=${caller.azp}")
    }

    private fun settle(caller: WorkerClient?, identity: WorkerIdentity, now: Instant): WorkerIdentity {
        if (identity.revokedAt != null || unapprovedName(identity.request) == null) return identity
        val id = identity.workerIdentityId
        if (generation < identity.issuedByGeneration) {
            refuse(
                caller,
                "workerIdentityId=$id",
                RefusalCode.APPROVALS_OUT_OF_DATE,
                "Grants has older approvals than the process that issued the worker identity `$id`, so it cannot answer for that identity.",
            )
        }
        store.revoke(id, now)
        log("worker identity revoked by a withdrawn approval workerIdentityId=$id sandboxId=${identity.request.sandboxId}${caller.logTail()}")
        return identity.copy(revokedAt = now)
    }

    private fun hiddenFrom(caller: WorkerCaller, identity: WorkerIdentity): Boolean {
        if (identity.request.suborg == caller.suborg) return false
        log(
            "worker identity answered as unknown, because it belongs to another suborg " +
                "workerIdentityId=${identity.workerIdentityId} azp=${caller.azp} " +
                "callerSuborg=${caller.suborg} owningSuborg=${identity.request.suborg}",
        )
        return true
    }

    private fun stateOf(identity: WorkerIdentity, now: Instant): WorkerIdentityState =
        when {
            identity.revokedAt != null -> WorkerIdentityState.REVOKED
            !now.isBefore(identity.request.expiresAt) -> WorkerIdentityState.EXPIRED
            else -> WorkerIdentityState.ACTIVE
        }

    private fun unapprovedName(request: WorkerIdentityRequest): Pair<String, String>? {
        val approval = approvals()[request.suborg] ?: SuborgApprovals()
        request.egress.sorted().firstOrNull { it !in approval.egress }?.let { return "egress" to it }
        request.secrets.sorted().firstOrNull { it !in approval.secrets }?.let { return "secrets" to it }
        return null
    }

    private fun refuseBadSandboxId(caller: WorkerClient, sandboxId: String) {
        val problem = when {
            sandboxId.isBlank() -> "The sandbox id is blank. Send a sandbox id that is not blank."
            sandboxId.any { it.isISOControl() || it == '\u2028' || it == '\u2029' } ->
                "The sandbox id has a control character or a line separator, and a line break in it would split a log line. " +
                    "Send a sandbox id with no control character and no line separator."
            else -> return
        }
        log("worker identity refused code=${RefusalCode.INVALID_SANDBOX_ID.name} azp=${caller.azp}")
        throw WorkerIdentityRefused(RefusalCode.INVALID_SANDBOX_ID, problem)
    }

    private fun shownId(sent: String): String = if (WORKER_IDENTITY_ID_FORM.matches(sent)) sent else "unrecognized"

    private fun refuse(caller: WorkerClient?, subject: String, code: RefusalCode, message: String): Nothing {
        log("worker identity refused $subject code=${code.name}${caller.logTail()}")
        throw WorkerIdentityRefused(code, message)
    }

    private fun WorkerClient?.logTail(): String = this?.let { " azp=${it.azp}" }.orEmpty()
}
