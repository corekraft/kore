package dev.kore.agentruntime.sandbox

data class CommandResult(val stdout: String, val stderr: String, val exitCode: Int)

interface SandboxActions {
    fun suspend(id: String)

    fun resume(id: String)

    fun run(id: String, command: String): CommandResult
}

open class SandboxActionFailed(message: String) : RuntimeException(message)

class SandboxActionUnavailable : RuntimeException(
    "blocked: this cluster cannot suspend, resume or run a command; stop the agent sandbox instead",
)

class SandboxNotHeld(val id: String) : RuntimeException(
    "blocked: the agent sandbox $id is not held by a caller any more; start a new one",
)
