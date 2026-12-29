package dev.kore.lanes.sandboxask

import dev.kore.lanes.flags.FlagSource
import java.time.Duration
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class SandboxAskConfiguration {
    @Bean
    fun agentRuntimeCallerSource(): AgentRuntimeCallerSource = AbsentAgentRuntimeCallerSource()

    @Bean
    fun sandboxAskPort(
        flags: FlagSource,
        callerSource: AgentRuntimeCallerSource,
        @Value("\${lanes.agent-runtime.base-url:}") baseUrl: String,
        @Value("\${lanes.sandbox-ask.connect-timeout:2s}") connectTimeout: Duration,
        @Value("\${lanes.sandbox-ask.request-timeout:10s}") requestTimeout: Duration,
    ): SandboxAskPort {
        val log = LoggerFactory.getLogger("dev.kore.lanes.sandboxask")
        val selector =
            SandboxAskPortSelector(
                flags = flags,
                baseUrl = baseUrl,
                log = log::info,
                connectTimeout = connectTimeout,
                requestTimeout = requestTimeout,
                callerSource = callerSource,
            )
        return selector.select()
    }
}
