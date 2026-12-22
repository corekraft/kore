package dev.kore.agentruntime.config

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import jakarta.servlet.http.HttpServletRequest
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class LocalRunTest {
    private val runner = ApplicationContextRunner()
        .withInitializer(ConfigDataApplicationContextInitializer())
        .withUserConfiguration(LocalCallerConfiguration::class.java, LocalArchiveConfiguration::class.java)

    private val request = Mockito.mock(HttpServletRequest::class.java)

    private val record = SandboxRecord(
        SandboxSpec("sandbox-7", "factory", "a6", "agent-runtime", "live", SandboxSize("standard", 4, 4)),
        SandboxState.ARCHIVING,
        "local-caller",
        Instant.EPOCH,
        Instant.EPOCH,
    )

    @Test
    fun `with no setting, there is no local caller and no local archive`() {
        runner.withPropertyValues("server.address=127.0.0.1").run { context ->
            assertTrue(context.getBeansOfType(CallerResolver::class.java).isEmpty())
            assertTrue(context.getBeansOfType(ArchivePort::class.java).isEmpty())
        }
    }

    @Test
    fun `with the local caller on and the server on 127-0-0-1, each request is the one caller`() {
        runner.withPropertyValues("agent-runtime.local-caller.enabled=true", "server.address=127.0.0.1")
            .run { context ->
                assertEquals(
                    Caller("local-caller", "factory", emptySet()),
                    context.getBean(CallerResolver::class.java).resolve(request),
                )
            }
    }

    @Test
    fun `the service refuses to start when a local stand-in is on and the server is not on 127-0-0-1`() {
        val settings = listOf("agent-runtime.local-caller.enabled", "agent-runtime.local-archive.enabled")
        val addresses = listOf(null, "0.0.0.0", "10.0.0.7", "::")

        settings.forEach { setting ->
            addresses.forEach { address ->
                val values = listOfNotNull("$setting=true", address?.let { "server.address=$it" })
                runner.withPropertyValues(*values.toTypedArray()).run { context ->
                    val cause = generateSequence(context.startupFailure) { it.cause }.last()
                    assertEquals(
                        "$setting is on and server.address is ${address ?: "not set"}. " +
                            "Set server.address to 127.0.0.1, or turn $setting off.",
                        cause.message,
                    )
                }
            }
        }
    }

    @Test
    fun `the local archive confirms and says that nothing is archived`(output: CapturedOutput) {
        runner.withPropertyValues("agent-runtime.local-archive.enabled=true", "server.address=127.0.0.1")
            .run { context ->
                val result = context.getBean(ArchivePort::class.java).archive(record)

                assertTrue(result is ArchiveResult.Confirmed)
            }

        assertTrue(output.all.contains("Nothing is archived for the agent sandbox sandbox-7."))
    }

    @Test
    fun `a request is refused until the setting is on`() {
        ApplicationContextRunner()
            .withBean(CallerResolver::class.java, { AgentRuntimeConfiguration().callerResolver() })
            .run { context ->
                assertThrows(CallerUnknown::class.java) {
                    context.getBean(CallerResolver::class.java).resolve(request)
                }
            }
    }
}
