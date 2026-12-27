package dev.kore.lanes.work

import dev.kore.lanes.flags.FlagSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class WorkConfiguration {
    @Bean
    fun allowancePort(): AllowancePort = DefaultAllowancePort()

    @Bean
    fun agentRuntimePort(flags: FlagSource): AgentRuntimePort =
        FlagGatedAgentRuntimePort(flags) {
            DefaultAgentRuntimePort()
        }

    @Bean
    fun workService(allowance: AllowancePort, agentRuntime: AgentRuntimePort): WorkService =
        WorkService(allowance, agentRuntime)
}
