package dev.kore.agentruntime.sandbox

import java.time.Instant

class FakeSandboxCluster : SandboxCluster {
    override val keepsRecords = true

    private val records = linkedMapOf<String, SandboxRecord>()

    private val ended = mutableSetOf<String>()

    private val lostIds = mutableSetOf<String>()

    private val undeletable = mutableSetOf<String>()

    private val undeletableOnce = mutableSetOf<String>()

    fun loseSandbox(id: String) {
        lostIds += id
    }

    fun failDelete(id: String) {
        undeletable += id
    }

    fun failDeleteOnce(id: String) {
        undeletableOnce += id
    }

    override fun lost(suborg: String): List<SandboxRecord> =
        records.values.filter { it.spec.suborg == suborg && it.spec.id in lostIds }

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

    override fun remember(record: SandboxRecord) {
        val current = records[record.spec.id] ?: return
        records[record.spec.id] = current.copy(
            lastActiveAt = record.lastActiveAt,
            endedBy = record.endedBy,
            earlyArchive = record.earlyArchive,
            runState = record.runState,
            runVersion = record.runVersion,
            runRequestId = record.runRequestId,
        )
    }

    override fun delete(id: String) {
        val refused = undeletableOnce.remove(id) || id in undeletable
        if (refused) throw SandboxActionFailed("the cluster refuses to delete the agent sandbox $id")
        records.remove(id)
    }
}
