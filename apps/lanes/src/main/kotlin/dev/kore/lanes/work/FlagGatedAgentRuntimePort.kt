package dev.kore.lanes.work

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class FlagGatedAgentRuntimePort(
    private val flags: FlagSource,
    private val selectPort: () -> AgentRuntimePort,
) : AgentRuntimePort {
    private val offPort = FakeAgentRuntimePort()
    private var chosen: AgentRuntimePort? = null

    override fun give(sandboxId: String, ticketNumber: Int, ticketDigest: String): GiveResult = current().give(sandboxId, ticketNumber, ticketDigest)

    override fun take(sandboxId: String): TakeResult = current().take(sandboxId)

    @Synchronized
    private fun current(): AgentRuntimePort {
        if (!isOn(FLAG, flags)) {
            return object : AgentRuntimePort {
                override fun give(sandboxId: String, ticketNumber: Int, ticketDigest: String): GiveResult =
                    GiveResult.Refused("work-off")

                override fun take(sandboxId: String): TakeResult = TakeResult.Refused("work-off")
            }
        }
        return chosen ?: selectPort().also { chosen = it }
    }

    private companion object {
        const val FLAG = "lanes-work"
    }
}
