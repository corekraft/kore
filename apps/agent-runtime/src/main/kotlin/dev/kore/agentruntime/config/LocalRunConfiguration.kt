package dev.kore.agentruntime.config

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.core.env.Environment

private const val LOOPBACK_ADDRESS = "127.0.0.1"

private fun requireLoopback(environment: Environment, setting: String) {
    val address = environment.getProperty("server.address")
    check(address == LOOPBACK_ADDRESS) {
        "$setting is on and server.address is ${address ?: "not set"}. " +
            "Set server.address to $LOOPBACK_ADDRESS, or turn $setting off."
    }
}

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["agent-runtime.local-caller.enabled"], havingValue = "true")
class LocalCallerConfiguration {
    @Bean
    @Primary
    fun localCallerResolver(environment: Environment): CallerResolver {
        requireLoopback(environment, "agent-runtime.local-caller.enabled")
        val caller = Caller(
            environment.getRequiredProperty("agent-runtime.local-caller.id"),
            environment.getRequiredProperty("agent-runtime.local-caller.suborg"),
            emptySet(),
        )
        return CallerResolver { caller }
    }
}

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["agent-runtime.local-archive.enabled"], havingValue = "true")
class LocalArchiveConfiguration {
    private val log = LoggerFactory.getLogger(LocalArchiveConfiguration::class.java)

    @Bean
    fun localArchivePort(environment: Environment): ArchivePort {
        requireLoopback(environment, "agent-runtime.local-archive.enabled")
        return ArchivePort { record ->
            val id = record.spec.id
            log.warn("Nothing is archived for the agent sandbox {}. The archive is a local stand-in.", id)
            ArchiveResult.Confirmed(
                "https://archive.invalid/$id/nothing-archived",
                "https://archive.invalid/$id/nothing-archived",
            )
        }
    }
}
