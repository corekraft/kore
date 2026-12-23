package dev.kore.agentruntimedemo

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import org.slf4j.LoggerFactory
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.core.env.Environment

private const val LOOPBACK = "127.0.0.1"
private const val NOTHING_ARCHIVED = "https://archive.invalid/nothing-archived"

@Configuration(proxyBeanMethods = false)
class DemoStandIns(environment: Environment) {
    private val log = LoggerFactory.getLogger(DemoStandIns::class.java)

    init {
        val address = environment.getProperty("server.address")
        check(address == LOOPBACK) {
            "The demo lets every request in as one caller, and server.address is ${address ?: "not set"}. " +
                "Set server.address to $LOOPBACK."
        }
    }

    @Bean
    @Primary
    fun demoFlagSource(): FlagSource = FlagSource { flag, _ -> flag == SUBSTRATE || flag == SANDBOX_API }

    @Bean
    @Primary
    fun demoCallerResolver(): CallerResolver {
        val caller = Caller("demo", "factory", emptySet())
        return CallerResolver { caller }
    }

    @Bean
    fun demoArchivePort(): ArchivePort = ArchivePort { record ->
        log.warn("Nothing is archived for the agent sandbox {}. The demo has no archive.", record.spec.id)
        ArchiveResult.Confirmed(NOTHING_ARCHIVED, NOTHING_ARCHIVED)
    }
}

fun demo(): SpringApplicationBuilder = SpringApplicationBuilder(Application::class.java, DemoStandIns::class.java)

fun main(args: Array<String>) {
    demo().run(*args)
}
