package dev.kore.agentruntime.sandbox

import java.time.Instant

class SandboxNotFound(id: String, person: Boolean = false) : RuntimeException(
    "No agent sandbox with id $id. " + if (person) {
        "Ask the agent client that holds the marked agent sandbox for its id. Then send the call again with that id."
    } else {
        "List the agent sandboxes of the suborg with list to see the ids."
    },
)

enum class ActorFault { CRASHED, SUSPENDED }

interface SandboxCluster {
    val servesStarts: Boolean get() = true

    fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord

    fun find(id: String): SandboxRecord?

    fun list(suborg: String): List<SandboxRecord>

    fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord

    fun delete(id: String)

    fun runEnded(id: String): Boolean = false

    fun fault(id: String): ActorFault? = null

    fun remember(record: SandboxRecord) = Unit

    fun unreadable(): List<String> = emptyList()

    fun suborgs(): Set<String> = emptySet()

    val keepsRecords: Boolean get() = false

    fun lost(suborg: String): List<SandboxRecord> = emptyList()
}
