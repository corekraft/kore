package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.CommandSignIn
import dev.kore.agentruntime.sandbox.EndReason
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.StartEnded
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class SubstrateCannotCheckTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val clock = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC)
    private var issued = 0
    private var checkExit = 11
    private var routerFailure: SubstrateFailed? = null

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
        warmPool = 0,
        quotas = mapOf("single" to 1),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun service(command: AteCommand = ate): SandboxService {
        val cluster = SubstrateSandboxCluster(
            command,
            AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            SandboxRecordFiles(directory),
            ActorChannel { actor, sent ->
                if (actor !in ate.actors) throw SubstrateFailed("atenet-router answered 404 for the actor $actor")
                routerFailure?.let { throw it }
                CommandResult("", "", if ("install_claude.py" in sent) 0 else checkExit)
            },
        )
        val ids = object : SandboxIds {
            override fun next(): String = "sbx-${++issued}"
        }
        return SandboxService(
            cluster, settings, clock, ids, NoArchiveAdapter,
            admission = LocalAdmission(),
            signIns = CommandSignIn(cluster, cluster),
        )
    }

    private fun request(key: String) = SandboxRequest(
        "single", "a6", "agent-runtime", "trial", "session-1", false, requestKey = key, signIn = true,
    )

    private fun cutOffStart(): String {
        val cutOff = AteCommand { if (it.first() == "resume") throw Error("the service stops here") else ate.run(it) }
        assertThrows(Error::class.java) { service(cutOff).start(request("key-a")) }
        return service().list("single").single().id
    }

    private fun SandboxService.sweep() = ExpirySweeper(this, settings, clock).sweep()

    private fun SandboxService.told() = notices("single").map { it.message }

    private fun unchecked(id: String) = "The service could not check for a sign-in in the agent sandbox $id, " +
        "and it could not sign out. If you signed in there, end its session in the account settings."

    @Test
    fun `a cut-off start that does not run says to start a new one with a new key`() {
        val id = cutOffStart()

        val refused = assertThrows(SandboxActionUnavailable::class.java) { service().runCommand(id, "uname") }

        assertEquals(
            "blocked: the start of the agent sandbox $id did not finish and it does not run, so it runs nothing. " +
                "The service deletes it at the next sweep; then start a new one with a new key.",
            refused.message,
        )
    }

    @Test
    fun `the sweep deletes a cut-off start that does not run, so its one place is free and its key is refused`() {
        cutOffStart()
        val service = service()

        service.sweep()

        assertEquals(emptyMap<String, String>(), ate.actors)
        val refused = assertThrows(StartEnded::class.java) { service.start(request("key-a")) }
        assertEquals(
            "blocked: the agent sandbox of this Idempotency-Key has ended; start a new one with a new key",
            refused.message,
        )
        service.start(request("key-b"))
        assertEquals(1, ate.actors.size)
    }

    private fun toldOfACutOffStartAs(state: String?, reason: EndReason) {
        val id = cutOffStart()
        val name = ate.actors.keys.single()
        if (state == null) ate.actors.remove(name) else ate.actors[name] = state
        val service = service()

        service.sweep()

        val deleted = "The agent sandbox $id is deleted, because it was not found. No archive of it exists, " +
            "because no archive adapter is set. The last results were not read. The service could not check for a " +
            "sign-in there. If you signed in, end its session in the account settings."
        val crashed = "The agent sandbox $id crashed and its files are gone. The service deletes it with no " +
            "archive. End its session in the account settings."
        val told = listOfNotNull(
            crashed.takeIf { reason == EndReason.CRASHED },
            unchecked(id),
            deleted.takeIf { reason == EndReason.LOST },
        )
        assertEquals(told, service.told())
        assertEquals(listOf(reason), service.ended("single").map { it.endedBecause })
        assertEquals(emptyMap<String, String>(), ate.actors)
    }

    @Test
    fun `the owner of a suspended cut-off start is also told that a copy of its memory can exist`(
        output: CapturedOutput,
    ) {
        val id = cutOffStart()
        ate.actors[ate.actors.keys.single()] = "ACTOR_STATE_SUSPENDED"
        val service = service()

        service.sweep()

        val suspended = "The agent sandbox $id was suspended, so a copy of its memory can exist. The service " +
            "deletes it with no archive. End its session in the account settings."
        assertEquals(listOf(suspended, unchecked(id)), service.told())
        assertEquals(listOf(EndReason.SUSPENDED), service.ended("single").map { it.endedBecause })
        assertTrue("ALARM: Substrate suspended the marked agent sandbox $id" in output.out, output.out)
    }

    @Test
    fun `the owner of a crashed cut-off start is told only that the service could not check`() =
        toldOfACutOffStartAs("ACTOR_STATE_CRASHED", EndReason.CRASHED)

    @Test
    fun `the owner of a cut-off start with no actor is told only that the service could not check`() =
        toldOfACutOffStartAs(null, EndReason.LOST)

    @Test
    fun `the log of a check that Substrate fails says what to read, and holds no output`(output: CapturedOutput) {
        val service = service()
        val id = service.start(request("key-a")).id
        routerFailure = SubstrateFailed(
            "atenet-router answered 500: made-up-value",
            withoutOutput = "atenet-router answered 500. Read the log of atenet-router.",
        )

        service.stop(id)

        assertTrue("atenet-router answered 500. Read the log of atenet-router." in output.out, output.out)
        assertFalse("made-up-value" in output.out, output.out)
    }

    @Test
    fun `a stop whose check cannot tell says so in each notice, and claims no sign-out`() {
        checkExit = 127
        val service = service()
        val id = service.start(request("key-a")).id

        service.stop(id)

        assertEquals(
            listOf(
                unchecked(id),
                "The agent sandbox $id is deleted, because it was stopped. " +
                    "No archive of it exists, because no archive adapter is set. " +
                    "The last results were not read. The service could not check for a sign-in there. If you " +
                    "signed in, end its session in the account settings.",
            ),
            service.told(),
        )
    }
}
