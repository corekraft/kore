package dev.kore.agentruntime.sandbox

import java.time.Instant

fun SandboxCluster.holdingOlderIdentities(): SandboxCluster {
    val cluster = this
    return object : SandboxCluster by cluster {
        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            val older = if (spec.signIn) spec.copy(workerIdentityId = "worker-${spec.id}") else spec
            return cluster.create(older, holder, startedAt)
        }
    }
}
