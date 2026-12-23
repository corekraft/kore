package dev.kore.agentruntimedemo

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.core.env.Environment

private const val LOOPBACK = "127.0.0.1"

@Configuration(proxyBeanMethods = false)
class DemoStandIns(environment: Environment) {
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
}

fun demo(): SpringApplicationBuilder = SpringApplicationBuilder(Application::class.java, DemoStandIns::class.java)

fun main(args: Array<String>) {
    demo().run(*args)
}
