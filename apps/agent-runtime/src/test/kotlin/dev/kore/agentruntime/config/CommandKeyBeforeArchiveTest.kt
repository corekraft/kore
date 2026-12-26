package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

class CommandKeyBeforeArchiveTest {
    @TestConfiguration(proxyBeanMethods = false)
    class KnownCallerConfig {
        @Bean
        @Primary
        fun knownCaller(): CallerResolver = CallerResolver { Caller("session-1", "factory", emptySet()) }
    }

    private fun started(check: ConfigurableApplicationContext.() -> Unit) {
        SpringApplicationBuilder(Application::class.java, FakeClusterConfig::class.java, KnownCallerConfig::class.java)
            .run("--server.port=0", "--agent-runtime.kubernetes.token-file=/nonexistent/token")
            .use { it.check() }
    }

    @Test
    fun `no archive adapter is set, because a command carries no Idempotency-Key yet`() =
        started {
            val archives = getBeansOfType(ArchivePort::class.java).values.filter { it !== NoArchiveAdapter }
            assertTrue(
                archives.isEmpty(),
                "An archive adapter is set, but a command carries no Idempotency-Key yet. Before you set an archive " +
                    "adapter, add the command key first: the command call must refuse a call with no Idempotency-Key " +
                    "with 400 FIELD_INVALID, and a test must assert that refusal. Then replace this test.",
            )
        }
}
