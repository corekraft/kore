package dev.kore.lanes.work

interface AllowancePort {
    fun allowGive(sandboxId: String, ticketNumber: Int): AllowanceResult
}

sealed interface AllowanceResult {
    data object Allowed : AllowanceResult

    data class Refused(val code: String) : AllowanceResult
}
