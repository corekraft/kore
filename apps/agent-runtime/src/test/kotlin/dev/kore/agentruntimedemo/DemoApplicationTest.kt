package dev.kore.agentruntimedemo

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import jakarta.servlet.http.HttpServletRequest
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private val SETTINGS = arrayOf(
    "--server.port=0",
    "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
    "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
    "--agent-runtime.substrate.router=router.invalid:443",
    "--agent-runtime.substrate.router-credentials=build.gradle.kts",
    "--agent-runtime.substrate.router-ca=build.gradle.kts",
)

@ExtendWith(OutputCaptureExtension::class)
class DemoApplicationTest {
    private fun started() = demo().run("--server.address=127.0.0.1", *SETTINGS)

    @Test
    fun `the demo runs agent sandboxes on Substrate and takes starts`() {
        started().use {
            val flags = it.getBean(FlagSource::class.java)

            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
            assertTrue(flags.isOn(SUBSTRATE, "cluster"))
            assertTrue(flags.isOn(SANDBOX_API, "demo"))
            assertFalse(flags.isOn("agent-runtime.another-flag", "demo"))
        }
    }

    @Test
    fun `each request to the demo is from the caller demo of the suborg factory`() {
        started().use {
            val caller = it.getBean(CallerResolver::class.java)
                .resolve(Mockito.mock(HttpServletRequest::class.java))

            assertEquals(Caller("demo", "factory", emptySet()), caller)
        }
    }

    @Test
    fun `the demo archive confirms, and the log says that nothing is archived`(output: CapturedOutput) {
        val spec = SandboxSpec("sandbox-7", "factory", "a6", "agent-runtime", "demo", SandboxSize("standard", 2, 1))
        val record = SandboxRecord(spec, SandboxState.ARCHIVING, "demo", Instant.EPOCH, Instant.EPOCH)

        started().use {
            assertInstanceOf(ArchiveResult.Confirmed::class.java, it.getBean(ArchivePort::class.java).archive(record))
        }

        assertTrue("Nothing is archived for the agent sandbox sandbox-7." in output.all)
    }

    @Test
    fun `the demo does not start when the server can be reached from outside the host`() {
        listOf(null, "0.0.0.0", "10.0.0.7", "::").forEach { address ->
            val bound = listOfNotNull(address?.let { "--server.address=$it" })

            val refused = assertThrows(Exception::class.java) {
                demo().run(*bound.toTypedArray(), *SETTINGS).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            assertEquals(
                "The demo lets every request in as one caller, and server.address is ${address ?: "not set"}. " +
                    "Set server.address to 127.0.0.1.",
                cause.message,
            )
        }
    }
}
