package dev.kore.agentruntime.sandbox

class FakeArchivePort(var failing: Set<String> = emptySet()) : ArchivePort {
    val asked = mutableListOf<String>()

    override fun archive(record: SandboxRecord): ArchiveResult {
        val id = record.spec.id
        asked += id
        if (id in failing) return ArchiveResult.Failed("the archive store is down")
        return ArchiveResult.Confirmed("https://archive.example/$id/transcript", "https://archive.example/$id/telemetry")
    }
}
