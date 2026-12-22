package dev.kore.agentruntime.identity

class FakeWorkerIdentityPort(private val approvedGrants: Set<String>) : WorkerIdentityPort {
    private val active = mutableSetOf<String>()

    override fun issue(request: IdentityRequest): IdentityAnswer {
        val unapproved = (request.egress + request.secrets).firstOrNull { it !in approvedGrants }
        if (unapproved != null) {
            return IdentityAnswer.Refused(
                GRANT_NOT_APPROVED,
                "The grant `$unapproved` is not approved. Ask for its approval, or take it out of the shape.",
            )
        }
        val workerIdentityId = "worker-${request.sandboxId}"
        active.add(workerIdentityId)
        return IdentityAnswer.Issued(workerIdentityId, request.egress, request.secrets, request.expiresAt)
    }

    override fun revoke(workerIdentityId: String) {
        active.remove(workerIdentityId)
    }

    fun isActive(workerIdentityId: String): Boolean = workerIdentityId in active
}
