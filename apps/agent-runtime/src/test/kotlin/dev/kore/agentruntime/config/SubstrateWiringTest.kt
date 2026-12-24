package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.io.IOException
import java.nio.file.DirectoryIteratorException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assumptions.assumeFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.core.env.SystemEnvironmentPropertySource

class SubstrateOn {
    @Bean
    @Primary
    fun substrateOnFlags(): FlagSource = FlagSource { flag, _ -> flag == SUBSTRATE }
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

@ExtendWith(OutputCaptureExtension::class)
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
        ).forEach { (bad, named) ->
            val good = mapOf("router" to "router.invalid:443", "router-credentials" to "build.gradle.kts")
            val others = mapOf("router-ca" to "build.gradle.kts", "records" to "$directory")
            val values = good + others + bad + ("kubeconfig" to "/nonexistent/kubeconfig")
            val settings = values.map { (name, value) -> "--agent-runtime.substrate.$name=$value" }

            val refused = assertThrows(Exception::class.java) {
                started(SubstrateOn::class.java, settings = settings).close()
            }

            val cause = generateSequence(refused as Throwable) { it.cause }.last()
            assertTrue(named in cause.message.orEmpty(), cause.message)
        }
    }

    @Test
    fun `with the flag on and no kubeconfig of its own, the service does not start`() {
        val refused = assertThrows(Exception::class.java) { started(SubstrateOn::class.java).close() }

        val cause = generateSequence(refused as Throwable) { it.cause }.last()
        assertTrue("agent-runtime.substrate.kubeconfig is not set" in cause.message.orEmpty(), cause.message)
    }

    private fun left(id: String, signIn: Boolean) {
        val size = SandboxSize("standard", 2, 1)
        val spec = SandboxSpec(id, "factory", "a6", "agent-runtime", "trial", size, signIn = signIn)
        val at = Instant.parse("2026-12-23T08:00:00Z")
        SandboxRecordFiles(directory).put(SandboxRecord(spec, SandboxState.HELD, "session-1", at, at))
    }

    private fun startedWithTheFlagOff() =
        started(settings = listOf("--agent-runtime.substrate.records=$directory")).use { }

    @Test
    fun `with the flag off, the records of marked agent sandboxes raise an alarm at the start`(
        output: CapturedOutput,
    ) {
        left("sbx-marked", signIn = true)
        left("sbx-plain", signIn = false)
        Files.writeString(directory.resolve("sbx-bad.json"), "not a record")

        startedWithTheFlagOff()

        val alarm = output.out.lines().single { "ALARM" in it }
        assertTrue("sbx-marked" in alarm && "sbx-bad" in alarm, alarm)
        assertFalse("sbx-plain" in alarm, alarm)
        assertTrue("agent-runtime.substrate is off" in alarm, alarm)
        val next = "Turn the flag on again. If you cannot, stop and ask agent-runtime. " +
            "End their sessions in the account settings."
        assertTrue(alarm.endsWith(next), alarm)
    }

    @Test
    fun `a listing that fails in an unchecked way raises an alarm with no text of the failure`(
        output: CapturedOutput,
    ) {
        alarmLeftRecords("$directory") { throw DirectoryIteratorException(IOException("a line of the disk")) }

        val alarm = output.out.lines().single { "ALARM" in it }
        assertTrue("cannot read the records" in alarm && "DirectoryIteratorException" in alarm, alarm)
        assertTrue("stop and ask agent-runtime" in alarm, alarm)
        assertFalse("a line of the disk" in output.out, output.out)
    }

    @Test
    fun `with no records setting, nothing is read and no alarm is raised`(output: CapturedOutput) {
        alarmLeftRecords("") { error("the records were read") }

        assertEquals(emptyList<String>(), output.out.lines().filter { "ALARM" in it })
    }

    @Test
    fun `with the flag off, a records directory that cannot be read raises an alarm and the service starts`(
        output: CapturedOutput,
    ) {
        val closed = Files.createDirectory(directory.resolve("closed"))
        Files.setPosixFilePermissions(closed, emptySet())
        try {
            assumeFalse(Files.isReadable(closed), "root reads a closed directory")

            started(settings = listOf("--agent-runtime.substrate.records=$closed")).use { }

            val alarm = output.out.lines().single { "ALARM" in it }
            assertTrue("cannot read the records" in alarm, alarm)
        } finally {
            Files.setPosixFilePermissions(closed, PosixFilePermissions.fromString("rwx------"))
        }
    }

    @Test
    fun `with the flag off and no record of a marked agent sandbox, the start raises no alarm`(
        output: CapturedOutput,
    ) {
        left("sbx-plain", signIn = false)

        startedWithTheFlagOff()

        assertEquals(emptyList<String>(), output.out.lines().filter { "ALARM" in it })
    }
}
