package dev.kore.agentruntime.sandbox

interface SandboxActions {
    fun suspend(id: String)

    fun resume(id: String)
}

open class SandboxActionFailed(
    message: String,
    val retry: Boolean = true,
    val leftBehind: String? = null,
) : RuntimeException(message)

class SandboxActionUnavailable : RuntimeException(
    "blocked: this cluster cannot suspend or resume an agent sandbox; stop the agent sandbox instead",
)

class SandboxNotHeld(val id: String, state: SandboxState) : RuntimeException(
    if (state == SandboxState.ARCHIVING) {
        "blocked: the agent sandbox $id is not stopped yet, because its archive is not confirmed; send the stop again"
    } else {
        "blocked: the agent sandbox $id is not held by a caller any more; start a new one"
    },
)
