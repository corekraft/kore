package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext

class CommandKeyBeforeArchiveTest {
    @TestConfiguration(proxyBeanMethods = false)
    class KnownCallerConfig {
        @Bean
        @Primary
        fun knownCaller(): CallerResolver = CallerResolver { Caller("session-1", "factory", emptySet()) }
    }

    @TestConfiguration(proxyBeanMethods = false)
    class TestArchiveConfig {
        @Bean
        fun testArchive(): ArchivePort =
            ArchivePort { ArchiveResult.Confirmed("test/transcript", "test/telemetry") }
    }

    private fun started(check: ConfigurableApplicationContext.() -> Unit) {
        SpringApplicationBuilder(
            Application::class.java,
            FakeClusterConfig::class.java,
            KnownCallerConfig::class.java,
            TestArchiveConfig::class.java,
        )
            .run("--server.port=0", "--agent-runtime.kubernetes.token-file=/nonexistent/token")
            .use { it.check() }
    }

    @Test
    fun `a service with an archive adapter refuses a command call that has no Idempotency-Key`() =
        started {
            val archives = getBeansOfType(ArchivePort::class.java).values.filter { it !== NoArchiveAdapter }
            if (archives.isNotEmpty()) {
                val id = getBean(SandboxService::class.java).start(
                    SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = false),
                ).id
                val mvc = MockMvcBuilders.webAppContextSetup(this as WebApplicationContext).build()
                val answer = mvc.perform(
                    post("/api/v1/agent-sandboxes/$id/commands")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""{"command":"echo hi"}"""),
                ).andReturn().response
                val body = answer.contentAsString
                assertEquals(
                    400,
                    answer.status,
                    "a command call with no Idempotency-Key answered ${answer.status}: $body",
                )
                assertTrue(body.contains("\"code\":\"FIELD_INVALID\""), "the refusal is not FIELD_INVALID: $body")
                assertTrue(
                    body.contains("Idempotency-Key"),
                    "the refusal does not name the missing Idempotency-Key: $body",
                )
            }
        }
}
