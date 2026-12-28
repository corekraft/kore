package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.ActorNotListening
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.ConnectException
import java.net.Socket
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private fun http(status: String, body: String) = "HTTP/1.1 $status\r\ncontent-length: ${body.length}\r\n\r\n$body"

private val CANNOT_CONNECT = http("503 Service Unavailable", "upstream connect error: Connection refused")

private class LateSandbox(var refusals: Int, private val refusal: String = CANNOT_CONNECT) {
    val received = mutableListOf<String>()

    fun open(): Socket = object : Socket() {
        private val sent = ByteArrayOutputStream()

        override fun getOutputStream() = sent

        override fun getInputStream(): InputStream = ByteArrayInputStream(answerTo(sent.toString()).toByteArray())

        override fun setSoTimeout(timeout: Int) = Unit

        override fun close() = Unit
    }

    private fun answerTo(request: String): String {
        received += request.substringBefore(" HTTP/1.1")
        if (refusals > 0) return refusal.also { refusals-- }
        if (request.startsWith("GET ")) return http("400 Bad Request", "{}")
        return http("200 OK", """{"stdout": "out", "stderr": "", "exitCode": 0}""")
    }
}

class SubstrateStartWaitTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val settings = AgentRuntimeSettings.Substrate(atespace = "trial-space", template = "shell-template")
    private val spec =
        SandboxSpec("7", "factory", "agent-runtime", "agent-runtime", "trial", SandboxSize("standard", 4, 4))

    private fun cluster(
        open: () -> Socket,
        settings: AgentRuntimeSettings.Substrate = this.settings,
        waits: Boolean = true,
        resumes: Boolean = true,
    ) = SubstrateSandboxCluster(
        ate,
        settings,
        SandboxRecordFiles(directory),
        RouterChannel(open, "router.invalid", settings) { waits },
        resumeWaits = { resumes },
    )

    private fun startAndRun(cluster: SubstrateSandboxCluster): CommandResult {
        cluster.create(spec, "session-1", Instant.parse("2026-12-22T22:00:00Z"))
        return cluster.run("7", "true")
    }

    @Test
    fun `a sandbox that listens late starts, gets one installer and takes the first command`() {
        val sandbox = LateSandbox(refusals = 3)

        assertEquals(CommandResult("out", "", 0), startAndRun(cluster(sandbox::open)))

        assertEquals(List(4) { "GET /" } + List(2) { "POST /commands" }, sandbox.received)
    }

    @Test
    fun `with the flag off, a start sends the installer at once and keeps the old answer`() {
        val sandbox = LateSandbox(refusals = 1)

        val failed = assertThrows(SubstrateFailed::class.java) {
            startAndRun(cluster(sandbox::open, waits = false))
        }

        assertTrue("atenet-router answered 503" in failed.message.orEmpty(), failed.message)
        assertEquals(listOf("POST /commands"), sandbox.received)
        assertTrue(ate.actors.isEmpty())
    }

    @Test
    fun `a start of an agent sandbox marked for sign-in waits too`() {
        val sandbox = LateSandbox(refusals = 1)

        cluster(sandbox::open).create(spec.copy(signIn = true), "session-1", Instant.parse("2026-12-22T22:00:00Z"))

        assertEquals(List(2) { "GET /" } + "POST /commands", sandbox.received)
    }

    @Test
    fun `a start waits while the router refuses the connection`() {
        val sandbox = LateSandbox(refusals = 0)
        var refused = false
        val open = { if (refused) sandbox.open() else throw IOException("No TLS connection", ConnectException("refused")).also { refused = true } }

        assertEquals(CommandResult("out", "", 0), startAndRun(cluster(open)))
    }

    @Test
    fun `a sandbox that never listens fails the start at the limit, gets no installer and is deleted`() {
        val sandbox = LateSandbox(refusals = Int.MAX_VALUE)

        val failed = assertThrows(SubstrateFailed::class.java) {
            startAndRun(cluster(sandbox::open, settings.copy(startWaitSeconds = 1)))
        }

        val message = failed.message.orEmpty()
        assertTrue("atenet-router answered 503 for the actor of this start" in message, message)
        assertTrue("Send the start again." in message && failed.retry && !failed.mayHaveRun, message)
        assertTrue(sandbox.received.size > 1 && sandbox.received.all { it == "GET /" }, sandbox.received.toString())
        assertTrue(ate.actors.isEmpty())
    }

    @Test
    fun `an interrupted start stops waiting, answers the refusal and keeps the interrupt`() {
        val sandbox = LateSandbox(refusals = Int.MAX_VALUE)
        var failure: Throwable? = null
        var interrupted = false
        val starting = Thread.ofPlatform().daemon().start {
            failure = runCatching { startAndRun(cluster(sandbox::open)) }.exceptionOrNull()
            interrupted = Thread.currentThread().isInterrupted
        }
        val end = System.nanoTime() + Duration.ofSeconds(10).toNanos()
        while (starting.stackTrace.none { it.methodName == "sleep" } && System.nanoTime() < end) Thread.onSpinWait()

        starting.interrupt()

        assertTrue(starting.join(Duration.ofSeconds(5)), "the start still waits")
        val message = failure?.message.orEmpty()
        assertTrue("atenet-router answered 503 for the actor of this start" in message, message)
        assertEquals(listOf("GET /"), sandbox.received)
        assertTrue(interrupted)
    }

    @Test
    fun `a probe answer that is no failed connection ends the wait, and the installer is sent once`() {
        val sandbox = LateSandbox(refusals = 1, refusal = http("403 Forbidden", "denied"))

        startAndRun(cluster(sandbox::open))

        assertEquals(listOf("GET /") + List(2) { "POST /commands" }, sandbox.received)
    }

    @Test
    fun `a command after a resume waits until the sandbox takes a connection`() {
        val sandbox = LateSandbox(refusals = 0)
        val cluster = cluster(sandbox::open, waits = false)
        cluster.create(spec, "session-1", Instant.parse("2026-12-22T22:00:00Z"))
        sandbox.received.clear()
        sandbox.refusals = 3

        cluster.resume("7")

        assertEquals(CommandResult("out", "", 0), cluster.run("7", "true"))
        assertEquals(List(4) { "GET /" } + "POST /commands", sandbox.received)
    }

    @Test
    fun `the start flag alone does not make a resume wait, and the old answer stays`() {
        val sandbox = LateSandbox(refusals = 0)
        val cluster = cluster(sandbox::open, resumes = false)
        cluster.create(spec, "session-1", Instant.parse("2026-12-22T22:00:00Z"))
        sandbox.received.clear()
        sandbox.refusals = 1

        cluster.resume("7")
        assertEquals(emptyList<String>(), sandbox.received)
        val failed = assertThrows(SubstrateFailed::class.java) { cluster.run("7", "true") }

        assertTrue("atenet-router answered 503" in failed.message.orEmpty(), failed.message)
        assertEquals(listOf("POST /commands"), sandbox.received)
    }

    @Test
    fun `with the resume flag off, a resume asks the channel for no wait`() {
        val asked = mutableListOf<String>()
        val channel = object : ActorChannel {
            override fun run(actor: String, command: String) = CommandResult("", "", 0)

            override fun awaitResumed(actor: String) {
                asked += actor
            }
        }
        val cluster = SubstrateSandboxCluster(
            ate,
            settings,
            SandboxRecordFiles(directory),
            channel,
            resumeWaits = { false },
        )
        cluster.create(spec, "session-1", Instant.parse("2026-12-22T22:00:00Z"))
        asked.clear()

        cluster.resume("7")

        assertEquals(emptyList<String>(), asked)
    }

    @Test
    fun `a resume whose sandbox never listens fails at the limit and sends no command`() {
        val sandbox = LateSandbox(refusals = 0)
        val cluster = cluster(sandbox::open, settings.copy(startWaitSeconds = 1))
        cluster.create(spec, "session-1", Instant.parse("2026-12-22T22:00:00Z"))
        sandbox.received.clear()
        sandbox.refusals = Int.MAX_VALUE

        val failed = assertThrows(ActorNotListening::class.java) { cluster.resume("7") }

        val message = failed.message.orEmpty()
        assertTrue("did not take a connection after its resume" in message, message)
        assertTrue(failed.retry && !failed.mayHaveRun, message)
        assertTrue(sandbox.received.size > 1 && sandbox.received.all { it == "GET /" }, sandbox.received.toString())
    }
}
