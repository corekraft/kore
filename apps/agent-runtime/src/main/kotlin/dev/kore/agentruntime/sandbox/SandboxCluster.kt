package dev.kore.agentruntime.sandbox

import java.time.Instant

class SandboxNotFound(id: String) :
    RuntimeException("No agent sandbox with id $id. List the agent sandboxes of the suborg with list to see the ids.")

enum class ActorFault { CRASHED, SUSPENDED }

interface SandboxCluster {
    fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord

    fun find(id: String): SandboxRecord?

    fun list(suborg: String): List<SandboxRecord>

    fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord

    fun delete(id: String)

    fun runEnded(id: String): Boolean = false

    fun fault(id: String): ActorFault? = null

    fun remember(record: SandboxRecord) = Unit

    fun unreadable(): List<String> = emptyList()

    fun unrecorded(): List<String> = emptyList()

    fun suborgs(): Set<String> = emptySet()

    val keepsRecords: Boolean get() = false

    fun lost(suborg: String): List<SandboxRecord> = emptyList()
}
