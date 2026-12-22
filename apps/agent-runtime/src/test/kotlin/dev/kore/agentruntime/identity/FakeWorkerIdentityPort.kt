package dev.kore.agentruntime.identity

class FakeWorkerIdentityPort(private val approvedGrants: Set<String>) : WorkerIdentityPort {
    private val issued = mutableMapOf<String, IdentityRequest>()
    private val revoked = mutableSetOf<String>()

    override fun issue(request: IdentityRequest): IdentityAnswer {
        val unapproved = (request.egress + request.secrets).firstOrNull { it !in approvedGrants }
        if (unapproved != null) {
            return IdentityAnswer.Refused(
                GRANT_NOT_APPROVED,
                "The grant `$unapproved` is not approved. Ask for its approval, or take it out of the shape.",
            )
        }
        val workerIdentityId = "worker-${request.sandboxId}"
        if (workerIdentityId in revoked) {
            return IdentityAnswer.Refused(
                "SANDBOX_ENDED",
                "The identity of `${request.sandboxId}` is revoked. Start a sandbox with a new sandbox id.",
            )
        }
        if (issued.getOrPut(workerIdentityId) { request } != request) {
            return IdentityAnswer.Refused(
                "SANDBOX_CONFLICT",
                "`${request.sandboxId}` has an identity for another request. Use a new sandbox id.",
            )
        }
        return IdentityAnswer.Issued(workerIdentityId, request.egress, request.secrets, request.expiresAt)
    }

    override fun revoke(workerIdentityId: String) {
        revoked.add(workerIdentityId)
    }

    fun isActive(workerIdentityId: String): Boolean = workerIdentityId in issued && workerIdentityId !in revoked
}
