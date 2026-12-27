package dev.kore.agentruntime.sandbox

import java.time.Instant

class FakeSandboxCluster : SandboxCluster {
    override val keepsRecords = true

    private val records = linkedMapOf<String, SandboxRecord>()

    private val ended = mutableSetOf<String>()

    fun failPod(id: String) {
        ended += id
    }

    fun endAgentContainer(id: String) {
        ended += id
    }

    override fun runEnded(id: String): Boolean = id in ended

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
        val state = if (holder == null) SandboxState.WARM else SandboxState.HELD
        val record = SandboxRecord(spec, state, holder, startedAt, startedAt)
        records[spec.id] = record
        return record
    }

    override fun find(id: String): SandboxRecord? = records[id]

    override fun list(suborg: String): List<SandboxRecord> = records.values.filter { it.spec.suborg == suborg }

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord {
        val current = records[id] ?: throw SandboxNotFound(id)
        val changed = current.copy(state = state, holder = holder)
        records[id] = changed
        return changed
    }

    override fun delete(id: String) {
        records.remove(id)
    }
}
