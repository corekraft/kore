package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.START_FILE_LIMIT
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.SandboxFilesNotWritten
import java.util.Base64
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxFileWriterTest {
    private val sent = mutableListOf<String>()
    private val sandboxId = "sandbox-42"

    private fun writerAnswering(exitCode: Int = 0, failingFolder: String? = null): SandboxFileWriter =
        SandboxFileWriter(sandboxId, ended = true) { command ->
            sent += command
            val failing = failingFolder != null && command.contains(failingFolder)
            CommandResult("", "", if (failing) exitCode else 0)
        }

    @Test
    fun `writes the ticket, the brief and the state, one command each, and each decodes to its text`() {
        writerAnswering().write(SandboxFiles("Ticket title\n\nTicket body.", "Do the brief.", "Half done."))

        assertEquals(3, sent.size)
        assertDecodes(sent[0], "~/start/ticket.md", "Ticket title\n\nTicket body.")
        assertDecodes(sent[1], "~/start/brief.md", "Do the brief.")
        assertDecodes(sent[2], "~/start/state.md", "Half done.")
    }

    @Test
    fun `writes the state file empty when the state is absent`() {
        writerAnswering().write(SandboxFiles("Ticket title\n\nTicket body.", "Do the brief.", ""))

        assertDecodes(sent[2], "~/start/state.md", "")
    }

    @Test
    fun `keeps each command under the channel body limit even for the largest allowed texts`() {
        val largest = "x".repeat(START_FILE_LIMIT)

        writerAnswering().write(SandboxFiles(largest, largest, largest))

        assertTrue(sent.all { it.length < 65536 })
    }

    @Test
    fun `names the file that a failed command did not write and tells the caller what to do`() {
        val refused = assertThrows(SandboxFilesNotWritten::class.java) {
            writerAnswering(exitCode = 1, failingFolder = "brief.md").write(
                SandboxFiles("Ticket title\n\nTicket body.", "Do the brief.", "Half done."),
            )
        }

        assertTrue(refused.message.orEmpty().contains("~/start/brief.md"))
        assertTrue(refused.message.orEmpty().contains("Send the start again"))
        assertEquals(sandboxId, refused.id)
        assertEquals(2, sent.size, "the writer stops at the failed file and does not write the state")
    }

    @Test
    fun `a failed file of an agent sandbox that the start did not make says the sandbox is kept and names its id`() {
        val refused = assertThrows(SandboxFilesNotWritten::class.java) {
            SandboxFileWriter(sandboxId, ended = false) { command ->
                CommandResult("", "", if (command.contains("brief.md")) 1 else 0)
            }.write(SandboxFiles("Ticket title\n\nTicket body.", "Do the brief.", "Half done."))
        }

        assertTrue(refused.message.orEmpty().contains("the agent sandbox is kept"), refused.message)
        assertFalse(refused.message.orEmpty().contains("is ended"), refused.message)
        assertTrue(refused.message.orEmpty().contains("DELETE /api/v1/agent-sandboxes/$sandboxId,"), refused.message)
        assertFalse(refused.message.orEmpty().contains("{id}"), refused.message)
        assertEquals(sandboxId, refused.id)
    }

    private fun assertDecodes(command: String, path: String, text: String) {
        assertTrue(command.contains(path), "the command writes $path")
        val encoded = Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8))
        assertTrue(command.contains("'$encoded'"), "the command carries the base64 of the text")
    }
}
