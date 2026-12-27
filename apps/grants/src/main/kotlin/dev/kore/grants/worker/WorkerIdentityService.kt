package dev.kore.grants.worker

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

private val MAX_LIFETIME: Duration = Duration.ofHours(24)

enum class WorkerIdentityState { ACTIVE, REVOKED, EXPIRED }

enum class RefusalCode(val status: Int) {
    INVALID_SANDBOX_ID(400),
    INVALID_EXPIRY(400),
    SANDBOX_ENDED(409),
    SANDBOX_CONFLICT(409),
    GRANT_NOT_APPROVED(422),
}

class WorkerIdentityRefused(val code: RefusalCode, message: String) : RuntimeException(message)

data class SuborgApprovals(val egress: Set<String> = emptySet(), val secrets: Set<String> = emptySet())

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
    val revokedAt: Instant? = null,
)

data class WorkerIdentityView(val identity: WorkerIdentity, val state: WorkerIdentityState)

data class IssueOutcome(val identity: WorkerIdentity, val created: Boolean)

class WorkerIdentityService(
    private val clock: Clock,
    private val approvals: Map<String, SuborgApprovals>,
    private val newId: () -> String,
    private val log: (String) -> Unit,
    private val store: WorkerIdentityStore = InMemoryWorkerIdentityStore(),
) {
    @Synchronized
    fun issue(submitted: WorkerIdentityRequest): IssueOutcome {
        refuseBadSandboxId(submitted.sandboxId)
        val request = submitted.copy(expiresAt = submitted.expiresAt.truncatedTo(ChronoUnit.MICROS))
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        store.findBySandbox(request.sandboxId)?.let { existing ->
            val id = existing.workerIdentityId
            val state = stateOf(existing, now)
            if (state != WorkerIdentityState.ACTIVE) {
                refuse(
                    request.sandboxId,
                    RefusalCode.SANDBOX_ENDED,
                    "Sandbox `${request.sandboxId}` has a worker identity that is ${state.name.lowercase()}. " +
                        "An ended sandbox gets no new identity. Start a sandbox with a new sandbox id.",
                )
            }
            if (existing.request != request) {
                refuse(
                    request.sandboxId,
                    RefusalCode.SANDBOX_CONFLICT,
                    "Sandbox `${request.sandboxId}` already has a worker identity for a different body. " +
                        "Send the same body as the first request, or use a new sandbox id.",
                )
            }
            log("worker identity repeated workerIdentityId=$id sandboxId=${request.sandboxId}")
            return IssueOutcome(existing, created = false)
        }

        if (!request.expiresAt.isAfter(now) || request.expiresAt.isAfter(now.plus(MAX_LIFETIME))) {
            refuse(
                request.sandboxId,
                RefusalCode.INVALID_EXPIRY,
                "The end time `${request.expiresAt}` is outside the allowed window. It must be after now (`$now`) " +
                    "and at most 24 hours after now. Send an `expiresAt` inside that window.",
            )
        }

        unapprovedName(request)?.let { (kind, name) ->
            refuse(
                request.sandboxId,
                RefusalCode.GRANT_NOT_APPROVED,
                "The $kind name `$name` is not approved for the suborg `${request.suborg}`. The whole request " +
                    "was refused, so no name was granted. Ask a person to approve it in the setting " +
                    "`grants.worker-identity.approved.${request.suborg}.$kind`.",
            )
        }

        val identity = WorkerIdentity(newId(), request, issuedAt = now)
        if (!store.insertIfNoSandbox(identity)) return issue(submitted)
        log("worker identity issued workerIdentityId=${identity.workerIdentityId} sandboxId=${request.sandboxId}")
        return IssueOutcome(identity, created = true)
    }

    @Synchronized
    fun read(workerIdentityId: String): WorkerIdentityView? {
        val identity = store.findById(workerIdentityId) ?: return null
        return WorkerIdentityView(identity, stateOf(identity, clock.instant()))
    }

    @Synchronized
    fun readBySandbox(sandboxId: String): WorkerIdentityView? {
        val identity = store.findBySandbox(sandboxId) ?: return null
        return WorkerIdentityView(identity, stateOf(identity, clock.instant()))
    }

    @Synchronized
    fun revoke(workerIdentityId: String) {
        val identity = store.findById(workerIdentityId) ?: return
        store.revoke(workerIdentityId, clock.instant().truncatedTo(ChronoUnit.MICROS))
        log("worker identity revoked workerIdentityId=$workerIdentityId sandboxId=${identity.request.sandboxId}")
    }

    private fun stateOf(identity: WorkerIdentity, now: Instant): WorkerIdentityState =
        when {
            identity.revokedAt != null -> WorkerIdentityState.REVOKED
            !now.isBefore(identity.request.expiresAt) -> WorkerIdentityState.EXPIRED
            else -> WorkerIdentityState.ACTIVE
        }

    private fun unapprovedName(request: WorkerIdentityRequest): Pair<String, String>? {
        val approval = approvals[request.suborg] ?: SuborgApprovals()
        request.egress.sorted().firstOrNull { it !in approval.egress }?.let { return "egress" to it }
        request.secrets.sorted().firstOrNull { it !in approval.secrets }?.let { return "secrets" to it }
        return null
    }

    private fun refuseBadSandboxId(sandboxId: String) {
        val problem = when {
            sandboxId.isBlank() -> "The sandbox id is blank. Send a sandbox id that is not blank."
            sandboxId.any { it.isISOControl() } ->
                "The sandbox id has a control character, and a line break in it would split a log line. " +
                    "Send a sandbox id with no control character."
            else -> return
        }
        log("worker identity refused code=${RefusalCode.INVALID_SANDBOX_ID.name}")
        throw WorkerIdentityRefused(RefusalCode.INVALID_SANDBOX_ID, problem)
    }

    private fun refuse(sandboxId: String, code: RefusalCode, message: String): Nothing {
        log("worker identity refused sandboxId=$sandboxId code=${code.name}")
        throw WorkerIdentityRefused(code, message)
    }
}
