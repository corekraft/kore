package dev.kore.agentruntimedemo

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import jakarta.servlet.http.HttpServletRequest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

private val SETTINGS = arrayOf(
    "--server.port=0",
    "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
    "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
    "--agent-runtime.substrate.router=router.invalid:443",
    "--agent-runtime.substrate.router-credentials=build.gradle.kts",
    "--agent-runtime.substrate.router-ca=build.gradle.kts",
)

class FakeCluster {
    @Bean
    @Primary
    fun fakeSandboxCluster(): SandboxCluster = FakeSandboxCluster()
}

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
    fun `the demo has no archive, so a stop is refused and the agent sandbox stays`() {
        val app = demo().sources(FakeCluster::class.java)

        app.run("--server.address=127.0.0.1", "--agent-runtime.warm-pool=0", *SETTINGS).use {
            val service = it.getBean(SandboxService::class.java)
            val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "demo", "demo", false)).id

            assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

            assertNotNull(it.getBean(SandboxCluster::class.java).find(id))
        }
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
