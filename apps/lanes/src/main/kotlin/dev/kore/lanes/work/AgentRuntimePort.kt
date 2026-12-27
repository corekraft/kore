package dev.kore.lanes.work

interface AgentRuntimePort {
    fun give(sandboxId: String, ticketNumber: Int): GiveResult

    fun take(sandboxId: String): TakeResult
}

sealed interface GiveResult {
    data class Started(val state: WorkState) : GiveResult

    data class Refused(val code: String, val retry: Boolean) : GiveResult
}

sealed interface TakeResult {
    data class Done(val ticket: Int, val base: String?, val digest: String?, val files: List<String>) : TakeResult

    data class Refused(val code: String, val retry: Boolean) : TakeResult
}

data class WorkState(val ticket: Int, val state: String, val code: String?, val digest: String?)
