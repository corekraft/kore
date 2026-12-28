package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.SandboxFilesNotWritten
import java.util.Base64

class SandboxFileWriter(
    private val id: String,
    private val ended: Boolean,
    private val run: (String) -> CommandResult,
) {
    fun write(files: SandboxFiles) {
        listOf("ticket" to files.ticket, "brief" to files.brief, "state" to files.state).forEach { (name, text) ->
            val path = "~/start/$name.md"
            val encoded = Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8))
            val answer = run("mkdir -p ~/start && printf %s '$encoded' | base64 -d > $path")
            if (answer.exitCode != 0) throw SandboxFilesNotWritten(id, path, answer.exitCode, ended)
        }
    }
}
