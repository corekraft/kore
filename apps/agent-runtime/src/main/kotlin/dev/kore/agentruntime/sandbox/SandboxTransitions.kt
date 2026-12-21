package dev.kore.agentruntime.sandbox

class IllegalTransition(message: String) : RuntimeException(message)

object SandboxTransitions {
    fun next(state: SandboxState, event: SandboxEvent): SandboxState {
        if (!accepts(state, event)) {
            throw IllegalTransition("cannot move from $state to ${target(event)}; $state accepts: ${accepted(state)}")
        }
        return target(event)
    }

    private fun accepts(state: SandboxState, event: SandboxEvent): Boolean = when (event) {
        SandboxEvent.CLAIM -> state == SandboxState.WARM
        SandboxEvent.BEGIN_ARCHIVE ->
            state == SandboxState.WARM || state == SandboxState.HELD || state == SandboxState.ARCHIVING
        SandboxEvent.ARCHIVE_CONFIRMED -> state == SandboxState.ARCHIVING || state == SandboxState.GONE
    }

    private fun accepted(state: SandboxState): String =
        SandboxEvent.entries.filter { accepts(state, it) }.joinToString(", ").ifEmpty { "none" }

    private fun target(event: SandboxEvent): SandboxState = when (event) {
        SandboxEvent.CLAIM -> SandboxState.HELD
        SandboxEvent.BEGIN_ARCHIVE -> SandboxState.ARCHIVING
        SandboxEvent.ARCHIVE_CONFIRMED -> SandboxState.GONE
    }
}
