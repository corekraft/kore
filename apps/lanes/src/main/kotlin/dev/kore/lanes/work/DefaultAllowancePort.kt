package dev.kore.lanes.work

class DefaultAllowancePort : AllowancePort {
    override fun allowGive(sandboxId: String, ticketNumber: Int): AllowanceResult =
        AllowanceResult.Refused("work-not-allowed")
}
