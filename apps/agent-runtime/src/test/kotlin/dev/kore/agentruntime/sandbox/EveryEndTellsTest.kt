package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

private enum class SignIn { YES, NO, UNKNOWN }

private enum class End(val why: String) {
    STOPPED("stopped"),
    IDLE("there was no work in it"),
    NO_SIGN_IN("no sign-in"),
    LAST_END("last end"),
    CRASHED("crashed"),
    SUSPENDED("suspended"),
    LOST("not found"),
}

private class EndingCluster(private val inner: FakeSandboxCluster = FakeSandboxCluster()) :
    SandboxCluster by inner {
    var unfinished = false
    var fault: ActorFault? = null
    var gone = false

    override fun fault(id: String) = fault
    override fun find(id: String) = inner.find(id)?.takeIf { !gone }?.copy(unfinished = unfinished)
    override fun list(suborg: String) = if (gone) emptyList() else marked(suborg)
    override fun lost(suborg: String) = if (gone) marked(suborg) else emptyList()

    private fun marked(suborg: String) = inner.list(suborg).map { it.copy(unfinished = unfinished) }
}

private class MovedClock : Clock() {
    var now: Instant = Instant.parse("2026-12-23T08:00:00Z")

    override fun instant(): Instant = now
    override fun getZone(): ZoneId = ZoneOffset.UTC
    override fun withZone(zone: ZoneId): Clock = this
}

class EveryEndTellsTest {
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

    private fun signIns(signIn: SignIn) = object : SignInPort {
        override fun hasSignedIn(id: String): Boolean {
            if (signIn == SignIn.UNKNOWN) throw SandboxSignInFailed("no answer")
            return signIn == SignIn.YES
        }

        override fun signOut(id: String): Boolean {
            if (signIn == SignIn.UNKNOWN) throw SandboxSignInFailed("no answer")
            return signIn == SignIn.YES
        }
    }

    private fun noticesOf(end: End, unfinished: Boolean, signIn: SignIn, archive: ArchivePort): List<String> {
        val cluster = EndingCluster()
        val clock = MovedClock()
        val ids = object : SandboxIds {
            override fun next(): String = "7"
        }
        val service = SandboxService(cluster, settings, clock, ids, archive, signIns = signIns(signIn))
        val id = service.start(
            SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true),
        ).id
        cluster.unfinished = unfinished
        fun after(hours: Long) {
            clock.now = clock.now.plus(Duration.ofHours(hours))
        }
        fun sweep() = ExpirySweeper(service, settings, clock).sweep()
        when (end) {
            End.STOPPED -> service.stop(id)
            End.IDLE -> {
                after(25)
                sweep()
            }
            End.NO_SIGN_IN -> {
                after(23)
                service.touch(id)
                after(1)
                sweep()
            }
            End.LAST_END -> {
                repeat(8) {
                    after(20)
                    service.touch(id)
                }
                after(9)
                sweep()
            }
            End.CRASHED -> {
                cluster.fault = ActorFault.CRASHED
                sweep()
            }
            End.SUSPENDED -> {
                cluster.fault = ActorFault.SUSPENDED
                sweep()
            }
            End.LOST -> {
                cluster.gone = true
                sweep()
            }
        }
        return service.notices("factory").map { it.message }
    }

    private fun told(end: End, signIn: SignIn, notices: List<String>): Boolean = notices.any {
        "delete" in it && end.why in it && (signIn == SignIn.NO || "end its session" in it.lowercase())
    }

    @Test
    fun `every end of a marked agent sandbox tells the owner that it is deleted, why, and to end the session`() {
        val archives = mapOf(
            "no archive adapter" to NoArchiveAdapter,
            "an archive adapter" to
                ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") },
        )
        val silent = archives.flatMap { (adapter, archive) ->
            End.entries.flatMap { end ->
                listOf(false, true).flatMap { unfinished ->
                    SignIn.entries
                        .filterNot { unfinished && it == SignIn.NO }
                        .filterNot { end == End.NO_SIGN_IN && it != SignIn.NO }
                        .mapNotNull { signIn ->
                            val notices = noticesOf(end, unfinished, signIn, archive)
                            val start = if (unfinished) "unfinished" else "finished"
                            "$end, $start, sign-in $signIn, $adapter: $notices".takeUnless {
                                told(end, signIn, notices)
                            }
                        }
                }
            }
        }

        assertEquals(emptyList<String>(), silent)
    }
}
