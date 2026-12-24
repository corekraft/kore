package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.SandboxRecord
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.SYNC
import java.nio.file.StandardOpenOption.TRUNCATE_EXISTING
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue

private val FILE_ID = Regex("[A-Za-z0-9_-][A-Za-z0-9._-]*")
private const val SUFFIX = ".json"

class SandboxRecordFiles(private val directory: Path) {
    private val json = jacksonObjectMapper()
    private val log = LoggerFactory.getLogger(SandboxRecordFiles::class.java)
    private val logged = mutableSetOf<Path>()

    @Synchronized
    fun get(id: String): SandboxRecord? = fileOf(id)?.takeUnless { Files.notExists(it) }?.let(::read)

    @Synchronized
    fun all(): List<SandboxRecord> = files().mapNotNull(::readable)

    @Synchronized
    fun unreadable(): List<String> =
        files().filter { readable(it) == null }.map { it.fileName.toString().removeSuffix(SUFFIX) }

    @Synchronized
    fun put(record: SandboxRecord) {
        val file = fileOf(record.spec.id)
            ?: throw SubstrateFailed("The id ${record.spec.id} cannot name a record file. Ask the owner of agent-runtime to fix the source of the ids.", retry = false)
        val partial = file.resolveSibling("${record.spec.id}.partial")
        io(file) {
            Files.writeString(partial, json.writeValueAsString(record), CREATE, TRUNCATE_EXISTING, SYNC)
            Files.move(partial, file, ATOMIC_MOVE)
        }
    }

    @Synchronized
    fun update(id: String, change: (SandboxRecord) -> SandboxRecord): SandboxRecord? =
        get(id)?.let(change)?.also(::put)

    @Synchronized
    fun write(id: String, next: (SandboxRecord?) -> SandboxRecord): SandboxRecord = next(get(id)).also(::put)

    @Synchronized
    fun remove(id: String) {
        val file = fileOf(id) ?: return
        io(file) { Files.deleteIfExists(file) }
    }

    private fun fileOf(id: String): Path? = id.takeIf { FILE_ID.matches(it) }?.let { directory.resolve("$it$SUFFIX") }

    private fun files(): List<Path> =
        io(directory) { Files.newDirectoryStream(directory, "*$SUFFIX").use { it.toList() } }

    private fun readable(file: Path): SandboxRecord? = try {
        read(file).also { logged.remove(file) }
    } catch (failure: SubstrateFailed) {
        if (logged.add(file)) log.warn("{}", failure.message)
        null
    }

    private fun read(file: Path): SandboxRecord =
        try {
            io(file) { json.readValue<SandboxRecord>(Files.readString(file)) }
        } catch (unparsed: JacksonException) {
            throw SubstrateFailed(
                "The record file $file is not a record of an agent sandbox. Restore the file. If you cannot, " +
                    "stop and ask agent-runtime. " +
                    "The parser says: ${unparsed.originalMessage}",
                retry = false,
            ).apply { initCause(unparsed) }
        }

    private fun <T> io(path: Path, block: () -> T): T =
        try {
            block()
        } catch (failure: IOException) {
            throw SubstrateFailed(
                "The records of the agent sandboxes cannot be read or written at $path: ${failure.message}. " +
                    "Make the directory of agent-runtime.substrate.records writable, with free space.",
            ).apply { initCause(failure) }
        }
}
