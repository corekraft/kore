package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

class SubstrateOn {
    @Bean
    @Primary
    fun substrateOnFlags(): FlagSource = FlagSource { flag, _ -> flag == SUBSTRATE }
}

class SubstrateWiringTest {
    private fun started(vararg sources: Class<*>, settings: List<String> = emptyList()): ConfigurableApplicationContext =
        SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java, *sources)
            .run("--server.port=0", *settings.toTypedArray())

    @Test
    fun `flags yaml declares the flag of Substrate, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(SUBSTRATE in manifest.names)
        assertFalse(manifest.isOn(SUBSTRATE, "cluster"))
    }

    @Test
    fun `with the flag off, the agent sandboxes are pods`() {
        started().use {
            assertInstanceOf(KubernetesSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with the flag on, the agent sandboxes are actors`() {
        val settings = listOf(
            "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
            "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
            "--agent-runtime.substrate.router=router.invalid:443",
        )

        started(SubstrateOn::class.java, settings = settings).use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with the flag on and no router, the service does not start`() {
        val kubeconfig = listOf("--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig")

        val refused = assertThrows(Exception::class.java) {
            started(SubstrateOn::class.java, settings = kubeconfig).close()
        }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.router is not set" in cause.message.orEmpty(), cause.message)
    }

    @Test
    fun `with the flag on and no kubeconfig of its own, the service does not start`() {
        val refused = assertThrows(Exception::class.java) { started(SubstrateOn::class.java).close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.kubeconfig is not set" in cause.message.orEmpty(), cause.message)
    }
}
