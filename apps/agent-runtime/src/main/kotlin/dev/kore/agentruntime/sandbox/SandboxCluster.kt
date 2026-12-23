package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE

import java.time.Instant

class SandboxNotFound(id: String) :
    RuntimeException("No agent sandbox with id $id. List the agent sandboxes of the suborg with list to see the ids.")

class PodStartsRefused : RuntimeException(
    "The flag $SANDBOX_API is on for this caller and the flag $SUBSTRATE is off, so no agent sandbox starts. " +
        "Ask the owner of agent-runtime to turn $SANDBOX_API off, or to turn $SUBSTRATE on when its " +
        "rollout criteria are met, and restart the service. You can still get, list and stop agent sandboxes.",
)

interface SandboxCluster {
    val startsSandboxes: Boolean get() = true

    fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord

    fun find(id: String): SandboxRecord?

    fun list(suborg: String): List<SandboxRecord>

    fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord

    fun delete(id: String)

    fun runEnded(id: String): Boolean = false
}
