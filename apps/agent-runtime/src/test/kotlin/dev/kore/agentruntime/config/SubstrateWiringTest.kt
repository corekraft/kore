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
import java.nio.file.Path
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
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
    @TempDir
    lateinit var directory: Path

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
            "--agent-runtime.substrate.router-credentials=build.gradle.kts",
            "--agent-runtime.substrate.router-ca=build.gradle.kts",
            "--agent-runtime.substrate.records=$directory",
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
    fun `with a bad router address, authority or credentials, the service does not start`() {
        listOf(
            "router" to "router.invalid" to "agent-runtime.substrate.router is not set to host:port",
            "router-ca" to "src" to "agent-runtime.substrate.router-ca names no readable file",
            "router-credentials" to "" to "agent-runtime.substrate.router-credentials names no readable file",
        ).forEach { (bad, named) ->
            val good = mapOf("router" to "router.invalid:443", "router-credentials" to "build.gradle.kts")
            val values = good + ("router-ca" to "build.gradle.kts") + bad + ("kubeconfig" to "/nonexistent/kubeconfig")
            val settings = values.map { (name, value) -> "--agent-runtime.substrate.$name=$value" }

            val refused = assertThrows(Exception::class.java) {
                started(SubstrateOn::class.java, settings = settings).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            assertTrue(named in cause.message.orEmpty(), cause.message)
        }
    }

    @Test
    fun `with the flag on and no writable directory for the records, the service does not start`() {
        val good = listOf(
            "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
            "--agent-runtime.substrate.router=router.invalid:443",
            "--agent-runtime.substrate.router-credentials=build.gradle.kts",
            "--agent-runtime.substrate.router-ca=build.gradle.kts",
        )
        listOf("", "/nonexistent/records", "build.gradle.kts").forEach { records ->
            val settings = good + "--agent-runtime.substrate.records=$records"

            val refused = assertThrows(Exception::class.java) {
                started(SubstrateOn::class.java, settings = settings).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            val named = "agent-runtime.substrate.records names no writable directory"
            assertTrue(named in cause.message.orEmpty(), cause.message)
        }
    }

    @Test
    fun `with the flag on and no kubeconfig of its own, the service does not start`() {
        val refused = assertThrows(Exception::class.java) { started(SubstrateOn::class.java).close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.kubeconfig is not set" in cause.message.orEmpty(), cause.message)
    }
}
