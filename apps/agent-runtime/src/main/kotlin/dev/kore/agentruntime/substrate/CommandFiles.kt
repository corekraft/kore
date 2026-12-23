package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandMarks
import java.io.IOException
import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.SYNC
import java.nio.file.StandardOpenOption.WRITE

class CommandFiles(private val directory: Path) : CommandMarks {
    override fun add(sandboxId: String, key: String, command: String): String? = io(sandboxId) { marks ->
        Files.createDirectories(marks)
        val file = marks.resolve(key)
        try {
            Files.writeString(file, command, CREATE_NEW, WRITE, SYNC)
            null
        } catch (_: FileAlreadyExistsException) {
            Files.readString(file)
        }
    }

    override fun remove(sandboxId: String, key: String) {
        io(sandboxId) { Files.deleteIfExists(it.resolve(key)) }
    }

    override fun forget(sandboxId: String) {
        io(sandboxId) { marks ->
            if (Files.isDirectory(marks)) {
                Files.newDirectoryStream(marks).use { files -> files.forEach(Files::delete) }
                Files.delete(marks)
            }
        }
    }

    private fun <T> io(sandboxId: String, block: (Path) -> T): T {
        val marks = directory.resolve("commands").resolve(sandboxId)
        return try {
            block(marks)
        } catch (failure: IOException) {
            throw SubstrateFailed(
                "The marks of the commands cannot be read or written at $marks: ${failure.message}. " +
                    "Make the directory of agent-runtime.substrate.records writable, with free space.",
            ).apply { initCause(failure) }
        }
    }
}
