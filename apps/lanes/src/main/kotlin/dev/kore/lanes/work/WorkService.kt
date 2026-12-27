package dev.kore.lanes.work

class WorkService(
    private val allowancePort: AllowancePort,
    private val agentRuntimePort: AgentRuntimePort,
) {
    fun give(sandboxId: String, ticketNumber: Int, ticketDigest: String): GiveResult {
        when (val allowanceResult = allowancePort.allowGive(sandboxId, ticketNumber)) {
            is AllowanceResult.Allowed ->
                return agentRuntimePort.give(sandboxId, ticketNumber, ticketDigest)

            is AllowanceResult.Refused ->
                return GiveResult.Refused(allowanceResult.code)
        }
    }

    fun take(sandboxId: String): TakeResult = agentRuntimePort.take(sandboxId)
}
