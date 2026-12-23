package dev.kore.agentruntime.substrate

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class CommandFilesTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `a mark that one service added, the next service finds`() {
        assertNull(CommandFiles(directory).add("sbx-1", "key", "first"))

        assertEquals("first", CommandFiles(directory).add("sbx-1", "key", "second"))
        assertNull(CommandFiles(directory).add("sbx-2", "key", "second"))
    }

    @Test
    fun `a removed mark and the marks of a forgotten sandbox are added again`() {
        val files = CommandFiles(directory)
        files.add("sbx-1", "key", "first")
        files.add("sbx-1", "other", "first")

        files.remove("sbx-1", "key")
        assertNull(files.add("sbx-1", "key", "second"))
        files.forget("sbx-1")

        assertNull(files.add("sbx-1", "other", "second"))
    }

    @Test
    fun `a mark that cannot be written is a failure, so the command does not run`() {
        Files.writeString(directory.resolve("commands"), "a file where the directory belongs")

        assertThrows(SubstrateFailed::class.java) { CommandFiles(directory).add("sbx-1", "key", "first") }
    }
}
