package dev.kore.lanes.work

class DefaultAgentRuntimePort : AgentRuntimePort {
    override fun give(sandboxId: String, ticketNumber: Int): GiveResult =
        GiveResult.Refused("work-no-client", false)

    override fun take(sandboxId: String): TakeResult =
        TakeResult.Refused("work-no-client", false)
}
