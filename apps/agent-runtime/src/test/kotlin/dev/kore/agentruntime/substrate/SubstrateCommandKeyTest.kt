package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.sandbox.CommandKey
import dev.kore.agentruntime.sandbox.CommandKeysFull
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.CommandResultUnknown
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class SubstrateCommandKeyTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val clock = Clock.fixed(Instant.parse("2026-12-25T08:00:00Z"), ZoneOffset.UTC)
    private val ran = CopyOnWriteArrayList<String>()
    private var issued = 0
    private var failNext: RuntimeException? = null
    private var gate: (String) -> Unit = {}

    private val channel = object : ActorChannel {
        override fun run(actor: String, command: String): CommandResult {
            gate(command)
            failNext?.let {
                failNext = null
                throw it
            }
            ran += command
            return CommandResult("out", "", 0)
        }

        override fun install(actor: String, command: String): CommandResult = CommandResult("", "", 0)
    }

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(4, 4),
            AgentRuntimeSettings.Dimensions(4, 6),
        ),
        warmPool = 0,
        quotas = mapOf("factory" to 2),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun service(): SandboxService = SandboxService(
        SubstrateSandboxCluster(
            { arguments -> ate.run(arguments) },
            AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            SandboxRecordFiles(directory),
            channel,
        ),
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "sbx-${++issued}"
        },
        admission = LocalAdmission(),
    )

    private fun request() = SandboxRequest(
        suborg = "factory",
        lane = "agent-runtime",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
    )

    @Test
    fun `a repeat of a command on Substrate runs once and answers its stored result`() {
        val service = service()
        val id = service.start(request()).id

        repeat(2) { assertEquals("out", service.runCommand(id, "echo out", "key-a").stdout) }

        assertEquals(listOf("echo out"), ran.toList())
    }

    @Test
    fun `after a restart on Substrate a repeat runs nothing and says the result is not known`() {
        val first = service()
        val id = first.start(request()).id
        first.runCommand(id, "echo out", "key-a")

        val restarted = service()
        assertThrows(CommandResultUnknown::class.java) { restarted.runCommand(id, "echo out", "key-a") }

        assertEquals(listOf("echo out"), ran.toList())
    }

    @Test
    fun `a key whose command was not sent is released on Substrate, so its repeat runs the command`() {
        val service = service()
        val id = service.start(request()).id
        failNext = SandboxActionFailed("The command was not sent.", mayHaveRun = false)

        assertThrows(SandboxActionFailed::class.java) { service.runCommand(id, "echo out", "key-a") }
        assertEquals("out", service.runCommand(id, "echo out", "key-a").stdout)

        assertEquals(listOf("echo out"), ran.toList())
    }

    @Test
    fun `a command that may have run on Substrate is not run again by its repeat`() {
        val service = service()
        val id = service.start(request()).id
        failNext = SandboxActionFailed("The sandbox cluster did not confirm the command.", mayHaveRun = true)

        assertThrows(SandboxActionFailed::class.java) { service.runCommand(id, "echo out", "key-a") }
        assertThrows(CommandResultUnknown::class.java) { service.runCommand(id, "echo out", "key-a") }

        assertEquals(emptyList<String>(), ran.toList())
    }

    @Test
    fun `a repeat while the first call still runs on Substrate answers its result is not known and runs nothing`() {
        val service = service()
        val id = service.start(request()).id
        val inside = CountDownLatch(1)
        val finish = CountDownLatch(1)
        val calls = AtomicInteger()
        gate = { _ ->
            if (calls.incrementAndGet() == 1) {
                inside.countDown()
                finish.await(10, TimeUnit.SECONDS)
            }
        }

        val first = thread { service.runCommand(id, "echo out", "key-a") }
        try {
            inside.await(10, TimeUnit.SECONDS)
            assertThrows(CommandResultUnknown::class.java) { service.runCommand(id, "echo out", "key-a") }
        } finally {
            finish.countDown()
            first.join()
        }

        assertEquals(listOf("echo out"), ran.toList())
    }

    @Test
    fun `after a restart on Substrate the 1000th key runs, and the 1001st is refused before the send`() {
        val first = service()
        val id = first.start(request()).id
        SandboxRecordFiles(directory).update(id) { record ->
            record.copy(commandKeys = List(999) { CommandKey("used-$it", "0".repeat(64)) })
        }

        val restarted = service()
        restarted.runCommand(id, "echo out", "key-1000")
        assertThrows(CommandKeysFull::class.java) { restarted.runCommand(id, "echo out", "key-1001") }

        assertEquals(listOf("echo out"), ran.toList())
    }
}
