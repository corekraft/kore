package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.annotation.AnnotationConfigApplicationContext

private class Screens(private val pods: FakeSandboxCluster = FakeSandboxCluster()) :
    SandboxCluster by pods, SandboxActions {
    val done = CopyOnWriteArrayList<String>()
    var closing = ""
    val stuck = CountDownLatch(1)
    var unreadable = false
    var unfinished = false
    var crashed = false
    var unstored = false
    var undeletable = false
    var unattachable = false

    override fun delete(id: String) =
        if (undeletable) throw SandboxActionFailed("made-up delete failure") else pods.delete(id)

    override fun remember(record: SandboxRecord) {
        if (unstored) throw SandboxActionFailed("made-up store failure")
        pods.remember(record)
    }

    override fun find(id: String): SandboxRecord? =
        if (unreadable) error("made-up cluster failure") else pods.find(id)?.copy(unfinished = unfinished)

    override fun fault(id: String): ActorFault? = ActorFault.CRASHED.takeIf { crashed }

    override fun suspend(id: String) = Unit

    override fun resume(id: String) = Unit

    override fun run(id: String, command: String): CommandResult = throw SandboxActionUnavailable()

    override fun terminal(
        id: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean,
    ): SandboxTerminal {
        if (unattachable) throw SandboxActionFailed("made-up attach failure")
        done += "open $id $name person=$person"
        return object : SandboxTerminal {
            override val accept = "abc"
            override val fromSandbox = InputStream.nullInputStream()
            override val toSandbox = OutputStream.nullOutputStream()

            override fun close() {
                done += "closed $id"
                if (closing == "throws") throw IOException("made-up-output")
                if (closing == "never returns") stuck.await()
            }
        }
    }
}

private class Ticking(var now: Instant = Instant.parse("2026-12-23T08:00:00Z")) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private const val NEW_ONE = "starts a new marked agent sandbox. Then attach to the new one with its id."
private const val PERSON_SESSION = "made-up-session"

@ExtendWith(OutputCaptureExtension::class)
class PersonTerminalServiceTest {
    private val clock = Ticking()
    private val cluster = Screens()
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(2, 4), AgentRuntimeSettings.Dimensions(4, 8)),
        warmPool = 0,
        quotas = mapOf("factory" to 5),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val ids = object : SandboxIds {
        private var last = 0

        override fun next() = "sbx-${++last}"
    }
    private var archiveFails = false
    private val confirming = ArchivePort {
        if (archiveFails) {
            ArchiveResult.Failed("made-up archive failure")
        } else {
            ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b")
        }
    }
    private var personAdmitted = true
    private var flagsUnreadable = false
    private val flags = FlagSource { flag, subject ->
        if (flagsUnreadable) error("made-up flag failure")
        personAdmitted && flag == CALLER_TOKENS && subject == "kore-terminal"
    }
    private var signedOut = false
    private var sessionsUnreadable = false
    private val sessions = PersonSessions { session ->
        if (sessionsUnreadable) error("made-up session failure")
        session == PERSON_SESSION && !signedOut
    }
    private val service = SandboxService(
        cluster,
        settings,
        clock,
        ids,
        confirming,
        flags = flags,
        personClientId = "kore-terminal",
        personSessions = sessions,
    )

    private fun sandbox(signIn: Boolean = true) = service
        .start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = signIn))
        .id

    private fun attach(id: String) = service.openPersonTerminal(id, "main", "key", 24, 80, PERSON_SESSION)

    private fun closed() = cluster.done.filter { it.startsWith("closed") }

    private fun lastWork() = service.records("factory").single().lastActiveAt

    private fun later() {
        clock.now += Duration.ofMinutes(10)
    }

    @Test
    fun `the person opens a terminal in a marked agent sandbox, on the session kept for the person`() {
        val id = sandbox()

        attach(id)

        assertEquals(listOf("open $id main person=true"), cluster.done)
    }

    @Test
    fun `the person opens no terminal in an agent sandbox without the mark`() {
        val id = sandbox(signIn = false)

        assertThrows(NotMarkedForAPerson::class.java) { attach(id) }

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `the opening of the terminal by the person counts as work`() {
        val id = sandbox()
        later()

        attach(id)

        assertEquals(clock.now, lastWork())
    }

    @Test
    fun `an opening of the terminal by the person counts as work from its start, also when it fails`() {
        val id = sandbox()
        later()
        cluster.unattachable = true

        assertThrows(SandboxActionFailed::class.java) { attach(id) }

        assertEquals(clock.now, lastWork())
    }

    @Test
    fun `an open terminal of the person is no work after its opening`() {
        val id = sandbox()
        attach(id)
        val opened = clock.now
        later()

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(opened, lastWork())
    }

    @Test
    fun `a refused opening of the terminal counts as no work`() {
        val id = sandbox()
        attach(id)
        val opened = clock.now
        later()

        assertThrows(PersonTerminalOpen::class.java) { attach(id) }

        assertEquals(opened, lastWork())
    }

    @Test
    fun `a lane opens no terminal in a marked agent sandbox, and that counts as no work`() {
        val id = sandbox()
        val started = clock.now
        later()

        assertThrows(SandboxMarked::class.java) { service.openTerminal(id, "main", "key", 24, 80) }

        assertEquals(started, lastWork())
    }

    @Test
    fun `the person gets the terminal when the time of use is not stored, and the log says it`(
        output: CapturedOutput,
    ) {
        val id = sandbox()
        cluster.unstored = true

        attach(id)

        assertEquals(listOf("open $id main person=true"), cluster.done)
        assertTrue("its time of use is not stored" in output.out, output.out)
        assertTrue("correct that cause, then use the agent sandbox again" in output.out, output.out)
    }

    @Test
    fun `an unfinished marked agent sandbox opens no terminal for the person`() {
        val id = sandbox()
        cluster.unfinished = true

        val refused = assertThrows(SandboxActionUnavailable::class.java) { attach(id) }

        assertEquals(
            "blocked: the start of the agent sandbox $id did not finish, so it runs nothing. The agent client that " +
                "holds it sends the start again with its Idempotency-Key. Then attach again.",
            refused.message,
        )
        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an unfinished marked agent sandbox that does not run tells the person who starts a new one`() {
        val id = sandbox()
        cluster.unfinished = true
        cluster.crashed = true

        val refused = assertThrows(SandboxActionUnavailable::class.java) { attach(id) }

        assertEquals(
            "blocked: the start of the agent sandbox $id did not finish and it does not run, so it runs nothing. " +
                "The service deletes it at the next sweep. The agent client that holds it $NEW_ONE",
            refused.message,
        )
    }

    @Test
    fun `a marked agent sandbox whose end has started opens no terminal for the person`() {
        val id = sandbox()
        cluster.undeletable = true
        assertThrows(SandboxActionFailed::class.java) { service.stop(id) }

        val refused = assertThrows(SandboxActionUnavailable::class.java) { attach(id) }

        assertEquals(
            "blocked: the end of the agent sandbox $id has started, so it runs nothing. The service deletes it at " +
                "the next sweep. The agent client that holds it $NEW_ONE",
            refused.message,
        )
        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a crashed marked agent sandbox opens no terminal for the person`() {
        val id = sandbox()
        cluster.crashed = true

        val refused = assertThrows(SandboxActionUnavailable::class.java) { attach(id) }

        assertEquals(
            "blocked: the agent sandbox $id crashed or was suspended, so it runs nothing. The service deletes it " +
                "at the next sweep. The agent client that holds it $NEW_ONE",
            refused.message,
        )
        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an ended marked agent sandbox tells the person who starts a new one`() {
        val id = sandbox()
        service.stop(id)

        val refused = assertThrows(SandboxNotHeld::class.java) { attach(id) }

        assertEquals(
            "blocked: the agent sandbox $id is not held by a caller any more. The agent client that held it $NEW_ONE",
            refused.message,
        )
    }

    @Test
    fun `a stop with no confirmed archive tells the person who sends it again and who starts a new one`() {
        val id = sandbox()
        archiveFails = true
        assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

        val refused = assertThrows(SandboxNotHeld::class.java) { attach(id) }

        assertEquals(
            "blocked: the agent sandbox $id is not stopped yet, because its archive is not confirmed. The agent " +
                "client that held it sends the stop again, then $NEW_ONE",
            refused.message,
        )
    }

    @Test
    fun `an id of no agent sandbox tells the person who knows the id`() {
        val refused = assertThrows(SandboxNotFound::class.java) { attach("sbx-99") }

        assertEquals(
            "No agent sandbox with id sbx-99. Ask the agent client that holds the marked agent sandbox for its id. " +
                "Then send the call again with that id.",
            refused.message,
        )
    }

    @Test
    fun `the delete of a crashed agent sandbox closes the terminal of the person`() {
        val id = sandbox()
        attach(id)
        cluster.crashed = true

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(listOf("closed $id"), closed())
    }

    @Test
    fun `the sweep closes a terminal of the person one hour after its opening`() {
        val id = sandbox()
        attach(id)
        val sweeper = ExpirySweeper(service, settings, clock)

        clock.now += Duration.ofMinutes(59)
        sweeper.sweep()
        assertEquals(emptyList<String>(), closed())

        clock.now += Duration.ofMinutes(1)
        sweeper.sweep()

        assertEquals(listOf("closed $id"), closed())
    }

    @Test
    fun `the sweep closes a terminal of the person after the person signs out`(output: CapturedOutput) {
        val id = sandbox()
        attach(id)
        val sweeper = ExpirySweeper(service, settings, clock)
        sweeper.sweep()
        assertEquals(emptyList<String>(), closed())

        signedOut = true
        sweeper.sweep()

        assertEquals(listOf("closed $id"), closed())
        assertTrue("the session of the person has ended" in output.out, output.out)
    }

    @Test
    fun `the sweep closes a terminal of the person when its session cannot be checked, and logs the cause`(
        output: CapturedOutput,
    ) {
        val id = sandbox()
        attach(id)
        sessionsUnreadable = true

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(listOf("closed $id"), closed())
        assertTrue("could not check the session of the person" in output.all, output.all)
        assertFalse("made-up session failure" in output.all, output.all)
    }

    @Test
    fun `the end of the agent sandbox closes the terminal of the person`() {
        val id = sandbox()
        attach(id)

        service.stop(id)

        assertEquals(listOf("closed $id"), closed())
    }

    @ParameterizedTest(name = "a close that {0} stops no end of the agent sandbox and no sweep")
    @ValueSource(strings = ["throws", "never returns"])
    fun badClose(close: String) {
        val first = sandbox()
        val second = sandbox()
        attach(first)
        attach(second)
        cluster.closing = close

        assertTimeoutPreemptively(Duration.ofSeconds(10)) {
            service.stop(first)
            clock.now += Duration.ofHours(1)
            ExpirySweeper(service, settings, clock).sweep()
        }

        assertNull(cluster.find(first))
        assertEquals(listOf("closed $first", "closed $second"), closed())
        cluster.stuck.countDown()
    }

    @Test
    fun `a terminal of the person is closed when its agent sandbox is gone from the cluster`() {
        val id = sandbox()
        attach(id)

        val sweeper = ExpirySweeper(service, settings, clock)
        sweeper.sweep()
        assertEquals(emptyList<String>(), closed())

        cluster.delete(id)
        sweeper.sweep()

        assertEquals(listOf("closed $id"), closed())
    }

    @Test
    fun `closes the terminal, and logs the cause, when its agent sandbox cannot be read`(output: CapturedOutput) {
        val id = sandbox()
        attach(id)
        cluster.unreadable = true

        service.closePersonTerminals()

        assertEquals(listOf("closed $id"), closed())
        assertTrue("IllegalStateException" in output.all, output.all)
        assertFalse("made-up cluster failure" in output.all, output.all)
        assertTrue("could not read the agent sandbox $id" in output.all, output.all)
    }

    @Test
    fun `the sweep closes the terminal when the flag of the person's client is off`(output: CapturedOutput) {
        val id = sandbox()
        attach(id)
        personAdmitted = false

        ExpirySweeper(service, settings, clock).sweep()

        assertEquals(listOf("closed $id"), closed())
        assertTrue("$id: the flag agent-runtime.caller-tokens is off" in output.all, output.all)
        assertTrue("Turn the flag on" in output.all, output.all)
    }

    @Test
    fun `the sweep closes the terminal when the flag of the person's client cannot be read`(output: CapturedOutput) {
        val id = sandbox()
        attach(id)
        flagsUnreadable = true

        assertThrows(RuntimeException::class.java) { ExpirySweeper(service, settings, clock).sweep() }

        assertEquals(listOf("closed $id"), closed())
        assertTrue("$id: the service could not read the flag agent-runtime.caller-tokens" in output.all, output.all)
        assertFalse("made-up flag failure" in output.all, output.all)
    }

    @ParameterizedTest(name = "a defect in the read of the {0} closes each terminal of the person and logs its stack")
    @ValueSource(strings = ["flag", "record"])
    fun defectInAnAdmission(
        read: String,
        output: CapturedOutput,
    ) {
        val first = sandbox()
        val second = sandbox()
        attach(first)
        attach(second)
        if (read == "flag") flagsUnreadable = true else cluster.unreadable = true

        service.closePersonTerminals()

        assertEquals(setOf("closed $first", "closed $second"), closed().toSet())
        assertTrue("A defect in the service, at the agent sandbox $first" in output.all, output.all)
        assertTrue("A defect in the service, at the agent sandbox $second" in output.all, output.all)
        assertTrue("java.lang.IllegalStateException" in output.all, output.all)
        assertFalse("made-up $read failure" in output.all, output.all)
        assertFalse("made-up cluster failure" in output.all, output.all)
    }

    @Test
    fun `a stop of the service closes the terminal of the person`() {
        val id = sandbox()
        attach(id)

        AnnotationConfigApplicationContext().apply {
            registerBean(SandboxService::class.java, Supplier { service })
            refresh()
            close()
        }

        assertEquals(listOf("closed $id"), closed())
    }
}
