package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext

class SubstrateWiringTest {
    private fun started(vararg settings: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java)
            .run(
                "--server.port=0",
                "--agent-runtime.api.enabled=true",
                "--agent-runtime.substrate.enabled=true",
                "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
                *settings,
            )

    @Test
    fun `with Substrate on, the agent sandboxes are actors and not pods`() {
        started(
            "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
            "--agent-runtime.substrate.router=router.invalid:443",
        ).use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with Substrate on and no router, the service does not start`() {
        val refused = assertThrows(Exception::class.java) {
            started("--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig").close()
        }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.router is not set" in cause.message.orEmpty(), cause.message)
    }

    @Test
    fun `with Substrate on and no kubeconfig of its own, the service does not start`() {
        val refused = assertThrows(Exception::class.java) { started().close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.kubeconfig is not set" in cause.message.orEmpty(), cause.message)
    }
}
