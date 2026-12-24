package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private const val CHECK = "d=\"\${CLAUDE_CONFIG_DIR:-\$HOME/.claude}\"; f=\"\$d/.credentials.json\"; " +
    "if test -f \"\$f\"; then exit 10; " +
    "elif test ! -e \"\$f\" && test ! -L \"\$f\" && { { test -d \"\$d\" && test -x \"\$d\"; } || " +
    "{ test ! -e \"\$d\" && test ! -L \"\$d\" && test -x \"\${d%/*}\"; }; }; then exit 11; fi; exit 12"
private const val SIGN_OUT = "timeout 60 claude auth logout >/dev/null 2>&1"

@ExtendWith(OutputCaptureExtension::class)
class CommandSignInTest {
    private val sent = mutableListOf<String>()
    private var checkExit = 10
    private var signOutExit = 0
    private var fault: ActorFault? = null
    private var removesFile = true

    private val actions = object : SandboxActions {
        override fun suspend(id: String) = error("The sign-in adapter suspends nothing.")

        override fun resume(id: String) = error("The sign-in adapter resumes nothing.")

        override fun run(id: String, command: String): CommandResult {
            sent += command
            val exit = if (command == CHECK) checkExit else signOutExit
            if (command == SIGN_OUT && exit == 0 && removesFile) checkExit = 11
            return CommandResult("a line", "another line", exit)
        }
    }

    private val records = FakeSandboxCluster()
    private val cluster = object : SandboxCluster by records {
        override fun fault(id: String) = this@CommandSignInTest.fault
    }
    private val signIn = CommandSignIn(cluster, actions)

    @Test
    fun `an agent sandbox with a credential file has a sign-in, and only the exit code of the check is read`() {
        assertEquals(true, signIn.hasSignedIn("7"))

        assertEquals(listOf(CHECK), sent)
    }

    @Test
    fun `an agent sandbox with no credential file has no sign-in`() {
        checkExit = 11

        assertEquals(false, signIn.hasSignedIn("7"))
    }

    @Test
    fun `a check that ends in another way cannot tell, and says what to do`() {
        checkExit = 127

        val unknown = assertThrows(SandboxSignInFailed::class.java) { signIn.hasSignedIn("7") }

        assertEquals(
            "The check for a sign-in in the agent sandbox 7 ended with exit code 127. " +
                "End its session in the account settings.",
            unknown.message,
        )
    }

    @Test
    fun `a check that ends with exit code 1 cannot tell`() {
        checkExit = 1

        assertThrows(SandboxSignInFailed::class.java) { signIn.hasSignedIn("7") }
    }

    @Test
    fun `an agent sandbox that does not run gets no command`() {
        fault = ActorFault.SUSPENDED

        val refused = assertThrows(SandboxSignInFailed::class.java) { signIn.signOut("7") }

        assertEquals(
            "The agent sandbox 7 does not run, so nothing is sent to it. End its session in the account settings.",
            refused.message,
        )
        assertThrows(SandboxSignInFailed::class.java) { signIn.hasSignedIn("7") }
        assertEquals(emptyList<String>(), sent)
    }

    @Test
    fun `a sign-out runs the sign-out of Claude Code and takes no output from it`() {
        signIn.signOut("7")

        assertEquals(listOf(CHECK, SIGN_OUT, CHECK), sent)
    }

    @Test
    fun `with no credential file, a sign-out has nothing to do`() {
        checkExit = 11

        signIn.signOut("7")

        assertEquals(listOf(CHECK), sent)
    }

    @Test
    fun `a sign-out that does not succeed fails with its exit code and none of its output`() {
        signOutExit = 1

        val failed = assertThrows(SandboxSignInFailed::class.java) { signIn.signOut("7") }

        assertEquals(
            "The sign-out in the agent sandbox 7 ended with exit code 1. End its session in the account settings.",
            failed.message,
        )
    }

    @Test
    fun `a sign-out that leaves the credential file fails, and says what to do`() {
        removesFile = false

        val failed = assertThrows(SandboxSignInFailed::class.java) { signIn.signOut("7") }

        assertEquals(
            "The sign-out in the agent sandbox 7 ran, and the credential file is still there. " +
                "End its session in the account settings.",
            failed.message,
        )
    }

    @Test
    fun `a cluster that runs commands and keeps records signs out in the sandbox`() {
        val running = object : SandboxCluster by records, SandboxActions by actions {}

        assertInstanceOf(CommandSignIn::class.java, signInFor(running)).signOut("7")

        assertEquals(listOf(CHECK, SIGN_OUT, CHECK), sent)
    }

    @Test
    fun `a cluster that runs no command, or keeps no records, has no sign-in adapter`() {
        val forgetful = object : SandboxCluster by records, SandboxActions by actions {
            override val keepsRecords = false
        }

        assertEquals(NoSignIn, signInFor(records))
        assertEquals(NoSignIn, signInFor(forgetful))
    }

    @Test
    fun `the log names why a sign-out and a check in the sandbox failed`(output: CapturedOutput) {
        signOutExit = 1
        val failing = service()
        failing.stop(failing.started())
        checkExit = 127
        val unknowing = service()
        unknowing.stop(unknowing.started())

        assertTrue("The sign-out in the agent sandbox 7 ended with exit code 1." in output.out, output.out)
        val unchecked = "The check for a sign-in in the agent sandbox 7 ended with exit code 127."
        assertTrue("takes it as made: $unchecked" in output.out, output.out)
    }

    private var now = Instant.parse("2026-12-23T08:00:00Z")
    private val clock = object : Clock() {
        override fun instant(): Instant = now
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId): Clock = this
    }

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("factory" to 4),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun service() = SandboxService(
        cluster, settings, clock,
        object : SandboxIds {
            override fun next(): String = "7"
        },
        NoArchiveAdapter, signIns = signIn,
    )

    private fun SandboxService.started() =
        start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true)).id

    private fun SandboxService.dayWithItsLastWorkAtHour23(id: String) {
        now = now.plus(Duration.ofHours(23))
        touch(id)
        now = now.plus(Duration.ofHours(1))
        ExpirySweeper(this, settings, clock).sweep()
    }

    @Test
    fun `a check that cannot tell does not end an agent sandbox at 24 hours with no sign-in`() {
        checkExit = 127
        val service = service()
        val id = service.started()

        service.dayWithItsLastWorkAtHour23(id)

        assertEquals(listOf(id), service.list("factory").map { it.id })
        assertNotNull(records.find(id))
    }

    @Test
    fun `an agent sandbox with no credential file ends at 24 hours with no sign-in`() {
        checkExit = 11
        val service = service()
        val id = service.started()

        service.dayWithItsLastWorkAtHour23(id)

        assertNull(records.find(id))
    }

    @Test
    fun `an agent sandbox whose sign-in was seen is asked no more`() {
        val service = service()
        val id = service.started()
        now = now.plus(Duration.ofHours(23))
        service.list("factory")
        service.touch(id)

        service.list("factory")

        assertEquals(listOf(CHECK), sent)
    }
}
