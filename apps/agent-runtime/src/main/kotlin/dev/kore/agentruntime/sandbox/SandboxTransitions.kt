package dev.kore.agentruntime.sandbox

class IllegalTransition(message: String) : RuntimeException(message)

object SandboxTransitions {
    fun next(state: SandboxState, event: SandboxEvent): SandboxState {
        val target = target(event)
        val allowed = when (event) {
            SandboxEvent.CLAIM -> state == SandboxState.WARM
            SandboxEvent.BEGIN_ARCHIVE ->
                state == SandboxState.WARM || state == SandboxState.HELD || state == SandboxState.ARCHIVING
            SandboxEvent.ARCHIVE_CONFIRMED -> state == SandboxState.ARCHIVING
        }
        if (!allowed) {
            throw IllegalTransition("cannot move from $state to $target")
        }
        return target
    }

    private fun target(event: SandboxEvent): SandboxState = when (event) {
        SandboxEvent.CLAIM -> SandboxState.HELD
        SandboxEvent.BEGIN_ARCHIVE -> SandboxState.ARCHIVING
        SandboxEvent.ARCHIVE_CONFIRMED -> SandboxState.GONE
    }
}
