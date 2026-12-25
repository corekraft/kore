package dev.kore.agentruntime.sandbox

enum class RunState { RUNNING, SUSPENDED }

data class RunCall(val requestId: String, val runVersion: Long)

data class RunStatus(val id: String, val runState: RunState, val runVersion: Long)

class RunStateStale(val status: RunStatus, action: String) : RuntimeException(
    "The agent sandbox ${status.id} is ${status.runState} at runVersion ${status.runVersion}, so this $action " +
        "changed nothing. Read runState and runVersion in this answer. Send a new call with a new requestId " +
        "and that runVersion only if you still want the run state to change.",
)
