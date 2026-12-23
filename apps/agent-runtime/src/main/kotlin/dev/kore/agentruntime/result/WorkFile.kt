package dev.kore.agentruntime.result

import tools.jackson.core.JacksonException
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.SYNC
import java.nio.file.StandardOpenOption.TRUNCATE_EXISTING
import java.time.Instant

class WorkStateDamaged(message: String) : RuntimeException(message)

interface WorkStore {
    fun load(): List<WorkRecord>

    fun save(records: List<WorkRecord>)
}

class MemoryWorkStore : WorkStore {
    private var kept = emptyList<WorkRecord>()

    override fun load(): List<WorkRecord> = kept

    override fun save(records: List<WorkRecord>) {
        kept = records
    }
}

private data class StoredWork(
    val suborg: String,
    val sandboxId: String,
    val ticket: Int,
    val base: String,
    val state: WorkPhase,
    val link: String?,
    val refusal: String?,
    val startedAt: Instant,
    val updatedAt: Instant,
    val requestKey: String?,
)

private data class StoredWorks(val works: List<StoredWork>)

class WorkFile(private val file: Path) : WorkStore {
    private val json = jacksonObjectMapper()

    override fun load(): List<WorkRecord> {
        if (!Files.exists(file)) return emptyList()
        val stored =
            try {
                json.readValue<StoredWorks>(Files.readString(file))
            } catch (_: JacksonException) {
                throw WorkStateDamaged(
                    "blocked: the file $file of the work state is damaged, so no new work starts. " +
                        "Ask the owner of agent-runtime to restore or remove it, then restart the service.",
                )
            }
        return stored.works.map {
            val view = WorkView(it.ticket, it.state, it.link, it.refusal)
            WorkRecord(it.suborg, it.sandboxId, it.base, view, it.startedAt, it.updatedAt, it.requestKey)
        }
    }

    override fun save(records: List<WorkRecord>) {
        val works =
            records.map {
                StoredWork(
                    it.suborg,
                    it.sandboxId,
                    it.view.ticket,
                    it.base,
                    it.view.state,
                    it.view.link,
                    it.view.refusal,
                    it.startedAt,
                    it.updatedAt,
                    it.requestKey,
                )
            }
        Files.createDirectories(file.parent)
        val partial = file.resolveSibling("${file.fileName}.partial")
        Files.writeString(partial, json.writeValueAsString(StoredWorks(works)), CREATE, TRUNCATE_EXISTING, SYNC)
        Files.move(partial, file, ATOMIC_MOVE)
    }
}
