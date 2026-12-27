package dev.kore.grants.worker

import java.time.Instant

interface WorkerIdentityStore {
    fun insertIfNoSandbox(identity: WorkerIdentity): Boolean

    fun findBySandbox(sandboxId: String): WorkerIdentity?

    fun findById(workerIdentityId: String): WorkerIdentity?

    fun revoke(workerIdentityId: String, at: Instant)
}

class InMemoryWorkerIdentityStore : WorkerIdentityStore {
    private val identitiesById = mutableMapOf<String, WorkerIdentity>()
    private val idsBySandbox = mutableMapOf<String, String>()

    override fun insertIfNoSandbox(identity: WorkerIdentity): Boolean {
        val sandboxId = identity.request.sandboxId
        if (sandboxId in idsBySandbox) return false
        identitiesById[identity.workerIdentityId] = identity
        idsBySandbox[sandboxId] = identity.workerIdentityId
        return true
    }

    override fun findBySandbox(sandboxId: String): WorkerIdentity? =
        idsBySandbox[sandboxId]?.let { identitiesById[it] }

    override fun findById(workerIdentityId: String): WorkerIdentity? = identitiesById[workerIdentityId]

    override fun revoke(workerIdentityId: String, at: Instant) {
        val identity = identitiesById[workerIdentityId] ?: return
        identitiesById[workerIdentityId] = identity.copy(revokedAt = identity.revokedAt ?: at)
    }
}
