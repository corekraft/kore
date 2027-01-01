package dev.kore.agentruntime.sandbox

enum class RunState { RUNNING, SUSPENDED }

data class RunCall(val requestId: String, val runVersion: Long)

data class RunStatus(val id: String, val runState: RunState, val runVersion: Long)

class RunStateStale(val status: RunStatus, action: String) : RuntimeException(
    "The agent sandbox ${status.id} is ${status.runState} at runVersion ${status.runVersion}. This $action " +
        "names another runVersion, so it did not run and changed nothing. Read runState and runVersion in this " +
        "answer. Send a new call with a new requestId and that runVersion only if you still want the run state " +
        "to change.",
)

class ResumeNotListening(val status: RunStatus, val retry: Boolean, val withoutOutput: String) : RuntimeException(
    "The agent sandbox ${status.id} is ${status.runState} at runVersion ${status.runVersion}, and it takes no " +
        "connection yet.",
)

class RequestIdReused(val id: String, requestId: String) : RuntimeException(
    "The requestId $requestId was used by another call on the agent sandbox $id, so this call did not run. " +
        "Send a new requestId for this call.",
)
