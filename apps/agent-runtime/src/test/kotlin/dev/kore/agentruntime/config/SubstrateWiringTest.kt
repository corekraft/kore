package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import java.nio.file.Path
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.core.env.SystemEnvironmentPropertySource

class SubstrateOn {
    @Bean
    @Primary
    fun substrateOnFlags(): FlagSource = FlagSource { flag, _ -> flag == SUBSTRATE }
}

class SandboxApiOnAlone {
    @Bean
    @Primary
    fun sandboxApiOnFlags(): FlagSource = FlagSource { flag, _ -> flag == SANDBOX_API }
}

class SubstrateCounted {
    @Bean
    @Primary
    fun countedFlags(): FlagSource = FlagSource { flag, _ ->
        if (flag == SUBSTRATE) reads.incrementAndGet()
        false
    }

    companion object {
        val reads = AtomicInteger()
    }
}

class SubstrateWiringTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `the variable that the chart sets is the time limit of the install step`() {
        val variables = mapOf<String, Any>("AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS" to "200")
        val environment = SystemEnvironmentPropertySource("systemEnvironment", variables)

        val bound = Binder(ConfigurationPropertySources.from(environment).filterNotNull())
            .bind("agent-runtime.substrate", AgentRuntimeSettings.Substrate::class.java)
            .get()

        assertEquals(200L, bound.installTimeoutSeconds)
    }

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
    fun `with the sandbox API on and Substrate off, the service does not start and names both flags`() {
        val refused = assertThrows(Exception::class.java) { started(SandboxApiOnAlone::class.java).close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.sandbox-api is on" in cause.message.orEmpty(), cause.message)
        assertTrue("agent-runtime.substrate is off" in cause.message.orEmpty(), cause.message)
    }

    @Test
    fun `with the flag on, the agent sandboxes are actors`() {
        val settings = listOf(
            "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
            "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
            "--agent-runtime.substrate.router=router.invalid:443",
            "--agent-runtime.substrate.endpoint=api.invalid:443",
            "--agent-runtime.substrate.token-file=build.gradle.kts",
            "--agent-runtime.substrate.atespace=trial-space",
            "--agent-runtime.substrate.template=shell-template",
            "--agent-runtime.substrate.router-credentials=build.gradle.kts",
            "--agent-runtime.substrate.router-ca=build.gradle.kts",
            "--agent-runtime.substrate.records=$directory",
        )

        started(SubstrateOn::class.java, settings = settings).use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `the service reads the flag of Substrate one time`() {
        SubstrateCounted.reads.set(0)

        started(SubstrateCounted::class.java).use { assertEquals(1, SubstrateCounted.reads.get()) }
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
    fun `with a bad router setting or records directory, the service does not start`() {
        listOf(
            "router" to "router.invalid" to "agent-runtime.substrate.router is not set to host:port",
            "router-ca" to "src" to "agent-runtime.substrate.router-ca names no readable file",
            "router-credentials" to "" to "agent-runtime.substrate.router-credentials names no readable file",
            "records" to "" to "agent-runtime.substrate.records names no writable directory",
            "records" to "build.gradle.kts" to "agent-runtime.substrate.records names no writable directory",
            "endpoint" to "" to "agent-runtime.substrate.endpoint is not set to host:port",
            "endpoint" to "api.invalid" to "agent-runtime.substrate.endpoint is not set to host:port",
            "token-file" to "" to "agent-runtime.substrate.token-file names no readable file",
            "token-file" to "src" to "agent-runtime.substrate.token-file names no readable file",
            "atespace" to "" to "agent-runtime.substrate.atespace is not set",
            "atespace" to "" to "an atespace that exists in Substrate",
            "template" to "" to "agent-runtime.substrate.template is not set",
            "template" to "" to "an actor template that exists in Substrate",
        ).forEach { (bad, named) ->
            val good = mapOf("router" to "router.invalid:443", "router-credentials" to "build.gradle.kts")
            val others = mapOf("router-ca" to "build.gradle.kts", "records" to "$directory")
            val api = mapOf("endpoint" to "api.invalid:443", "token-file" to "build.gradle.kts")
            val setup = mapOf("atespace" to "trial-space", "template" to "shell-template")
            val values = good + others + api + setup + bad + ("kubeconfig" to "/nonexistent/kubeconfig")
            val settings = values.map { (name, value) -> "--agent-runtime.substrate.$name=$value" }

            val refused = assertThrows(Exception::class.java) {
                started(SubstrateOn::class.java, settings = settings).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            assertTrue(named in cause.message.orEmpty(), cause.message)
        }
    }

    private fun completeSettings(): List<String> = listOf(
        "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
        "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
        "--agent-runtime.substrate.router=router.invalid:443",
        "--agent-runtime.substrate.endpoint=api.invalid:443",
        "--agent-runtime.substrate.token-file=build.gradle.kts",
        "--agent-runtime.substrate.atespace=trial-space",
        "--agent-runtime.substrate.template=shell-template",
        "--agent-runtime.substrate.router-credentials=build.gradle.kts",
        "--agent-runtime.substrate.router-ca=build.gradle.kts",
        "--agent-runtime.substrate.records=$directory",
    )

    @Test
    fun `with the flag on, an end setting of a marked agent sandbox outside its limit stops the start`() {
        listOf(
            Triple("sign-in-idle-hours", "25", "1 to 24"),
            Triple("sign-in-idle-hours", "0", "1 to 24"),
            Triple("sign-in-alive-hours", "169", "1 to 168"),
            Triple("sign-in-alive-hours", "0", "1 to 168"),
            Triple("sweep-seconds", "61", "1 to 60"),
            Triple("sweep-seconds", "0", "1 to 60"),
        ).forEach { (name, value, range) ->
            val settings = completeSettings() + "--agent-runtime.expiry.$name=$value"

            val refused = assertThrows(Exception::class.java) {
                started(SubstrateOn::class.java, settings = settings).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            val named = "The flag agent-runtime.substrate is on and agent-runtime.expiry.$name is $value. " +
                "Set it from $range."
            assertTrue(named in cause.message.orEmpty(), cause.message)
        }
    }

    @Test
    fun `with the flag on, each end setting at its limit starts the service`() {
        val atTheLimits = listOf(
            "--agent-runtime.expiry.sign-in-idle-hours=24",
            "--agent-runtime.expiry.sign-in-alive-hours=168",
            "--agent-runtime.expiry.sweep-seconds=60",
        )

        started(SubstrateOn::class.java, settings = completeSettings() + atTheLimits).use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with the flag off, an end setting over its limit does not stop the start`() {
        started(settings = listOf("--agent-runtime.expiry.sign-in-idle-hours=25")).use {
            assertInstanceOf(KubernetesSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with the flag on and no kubeconfig of its own, the service does not start`() {
        val refused = assertThrows(Exception::class.java) { started(SubstrateOn::class.java).close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.kubeconfig is not set" in cause.message.orEmpty(), cause.message)
    }
}
