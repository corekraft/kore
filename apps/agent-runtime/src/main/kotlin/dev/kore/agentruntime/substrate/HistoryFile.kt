package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.History
import dev.kore.agentruntime.sandbox.HistoryStore
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.SYNC
import java.nio.file.StandardOpenOption.TRUNCATE_EXISTING
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue

class HistoryFile(private val file: Path) : HistoryStore {
    private val json = jacksonObjectMapper()
    private val log = LoggerFactory.getLogger(HistoryFile::class.java)
    private val aside = file.resolveSibling("${file.fileName}.unreadable")

    @Volatile
    private var failed = false

    override fun unsaved(): Boolean = failed

    override fun damaged(): String? = if (Files.notExists(aside)) {
        null
    } else {
        "The history of the ended agent sandboxes does not parse, so a marked start can repeat an ended one. " +
            "Stop the service, add the repaired entries of $aside to $file, delete $aside, " +
            "and start the service again."
    }

    override fun load(): History {
        if (Files.notExists(file)) return History()
        return try {
            json.readValue<History>(Files.readString(file))
        } catch (unparsed: JacksonException) {
            Files.move(file, aside, REPLACE_EXISTING)
            log.warn(
                "The history file {} does not parse, so the service starts with no history. The file is now {}. " +
                    "End the session of each marked agent sandbox that it names. The parser says: {}",
                file,
                aside,
                unparsed.originalMessage,
            )
            History()
        } catch (unreadable: IOException) {
            throw IllegalStateException(
                "The history file $file cannot be read, so the service does not start. Make the file and the " +
                    "directory of agent-runtime.substrate.records readable, and start the service again.",
                unreadable,
            )
        }
    }

    override fun save(history: History) {
        try {
            Files.createDirectories(file.parent)
            val partial = file.resolveSibling("${file.fileName}.partial")
            Files.writeString(partial, json.writeValueAsString(history), CREATE, TRUNCATE_EXISTING, SYNC)
            Files.move(partial, file, ATOMIC_MOVE)
            failed = false
        } catch (failure: IOException) {
            failed = true
            log.warn(
                "The history of the agent sandboxes cannot be saved at {}: {}. A restart now loses it. " +
                    "Make the directory of agent-runtime.substrate.records writable, with free space.",
                file,
                failure.message,
            )
        }
    }
}
