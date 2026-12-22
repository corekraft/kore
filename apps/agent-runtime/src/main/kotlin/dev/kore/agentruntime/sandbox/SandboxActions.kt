package dev.kore.agentruntime.sandbox

import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream

interface ActorTerminal : Closeable {
    val accept: String
    val fromActor: InputStream
    val toActor: OutputStream
}

data class CommandResult(val stdout: String, val stderr: String, val exitCode: Int)

interface SandboxActions {
    fun suspend(id: String)

    fun resume(id: String)

    fun run(id: String, command: String): CommandResult

    fun terminal(id: String, name: String, key: String, rows: Int, cols: Int): ActorTerminal =
        throw SandboxActionUnavailable()
}

open class SandboxActionFailed(message: String) : RuntimeException(message)

class SandboxActionUnavailable : RuntimeException(
    "blocked: this cluster cannot suspend, resume or run a command; stop the agent sandbox instead",
)

class SandboxNotHeld(val id: String) : RuntimeException(
    "blocked: the agent sandbox $id is not held by a caller any more; start a new one",
)
