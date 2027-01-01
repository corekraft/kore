package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.flags.GRANTS
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.identity.IdentityAnswer
import dev.kore.agentruntime.identity.IdentityRequest
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.shape.ShapeRefusal
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory

private const val GRANT = "made-up-payments"
private const val BROKEN_GRANT_FILE =
    "sandbox-grants.yaml is no YAML, so no agent sandbox starts. " +
        "Write grants as a map of grant name to host, port and header."
private val brokenGrantFile: () -> Set<String> = { throw IllegalArgumentException(BROKEN_GRANT_FILE) }

internal class RecordingGrantIdentity : WorkerIdentityPort {
    val asked = mutableListOf<IdentityRequest>()

    override fun issue(request: IdentityRequest): IdentityAnswer {
        asked.add(request)
        return IdentityAnswer.Issued("worker-${request.sandboxId}", request.egress, request.secrets, request.expiresAt)
    }

    override fun revoke(workerIdentityId: String) {}
}

private class RecordingPlaces : AdmissionPort {
    val asked = mutableListOf<AdmissionRequest>()

    override fun admit(request: AdmissionRequest): Admission {
        asked.add(request)
        return Admission.Start
    }

    override fun release(sandboxId: String) {}
}

class SandboxGrantTest {
    private val now = Instant.parse("2026-12-30T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(4, 4),
            AgentRuntimeSettings.Dimensions(4, 6),
        ),
        warmPool = 0,
        quotas = mapOf("factory" to 8, "acme" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", "registry.example/agent-sandbox:1"),
    )
    private val ids = object : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-${++last}"
    }
    private val cluster = FakeSandboxCluster()
    private val identity = RecordingGrantIdentity()
    private val places = RecordingPlaces()
    private val request = SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false)

    private fun shape(secrets: List<String>) = WorkloadShape(4, 4, emptyList(), secrets, 24)

    private fun service(
        flagsOn: Boolean = true,
        identityPort: WorkerIdentityPort? = identity,
        grants: () -> Set<String> = { setOf(GRANT) },
    ) = SandboxService(
        cluster,
        settings,
        clock,
        ids,
        FakeArchivePort(),
        admission = places,
        identity = identityPort,
        flags = FlagSource { flag, _ -> flagsOn && flag == GRANTS },
        grants = grants,
    )

    @Test
    fun `with the flag off and a broken grant file, the service starts and a start without a grant works`() {
        val view = service(flagsOn = false, grants = brokenGrantFile).start(request)

        assertEquals("sbx-1", view.id)
        assertEquals(1, cluster.list("factory").size)
    }

    @Test
    fun `with the flag on, a named grant and a broken file, the start gets the clear refusal and the service creates nothing`() {
        val failed = assertThrows(IllegalArgumentException::class.java) {
            service(flagsOn = true, grants = brokenGrantFile)
                .start(request.copy(shape = shape(listOf(GRANT))))
        }

        assertEquals(BROKEN_GRANT_FILE, failed.message)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
        assertEquals(emptyList<IdentityRequest>(), identity.asked)
    }

    @Test
    fun `a named grant is refused while the flag is off, and nothing is created`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service(flagsOn = false, grants = brokenGrantFile).start(request.copy(shape = shape(listOf(GRANT))))
        }

        assertEquals("SHAPE_FIELD_NOT_APPLIED", failed.refusal.code)
        assertEquals(
            "blocked: the service does not apply the field secrets of the shape yet; send secrets as an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
        assertEquals(emptyList<IdentityRequest>(), identity.asked)
    }

    @Test
    fun `a start with an egress name is refused with the flag on, and nothing is created`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service().start(request.copy(shape = WorkloadShape(4, 4, listOf("github"), listOf(GRANT), 24)))
        }

        assertEquals("SHAPE_FIELD_NOT_APPLIED", failed.refusal.code)
        assertEquals(
            "blocked: the service does not apply the field egress of the shape yet; send egress as an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
    }

    @Test
    fun `an unmarked start that names a grant is refused before any call to Grants, and creates nothing`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service().start(request.copy(shape = shape(listOf(GRANT))))
        }

        assertEquals(ShapeRefusal.GRANT_NEEDS_MARK, failed.refusal.code)
        assertEquals(
            "blocked: the shape names the grant $GRANT, and a start with a grant must be marked for sign-in; " +
                "send signIn true with the grant, or send secrets as an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
        assertEquals(emptyList<IdentityRequest>(), identity.asked)
    }

    @Test
    fun `an unmarked start with no grant asks its identity for no secrets, as before`() {
        service().start(request)

        assertEquals(emptyList<String>(), identity.asked.single().secrets)
    }

    @Test
    fun `the start body with sign in and one grant asks its identity for that grant and keeps it on the sandbox`() {
        val start = SandboxRequest("acme", "a6", "lanes", "7468", "session-1", false, signIn = true, shape = shape(listOf(GRANT)))

        val view = service().start(start)

        assertEquals(
            IdentityRequest(
                view.id,
                "acme",
                "lanes",
                "a6",
                "7468",
                "session-1",
                emptyList(),
                listOf(GRANT),
                now.plusSeconds(24 * 3600),
            ),
            identity.asked.single(),
        )
        assertEquals(GRANT, cluster.find(view.id)?.spec?.grant)
    }

    @Test
    fun `a start that names two grants is refused, and nothing is created`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service().start(request.copy(shape = shape(listOf(GRANT, "other-grant"))))
        }

        assertEquals("TOO_MANY_GRANTS", failed.refusal.code)
        assertEquals(
            "blocked: the shape names 2 grants, and a start holds one grant; " +
                "send one grant name in secrets, or an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
        assertEquals(emptyList<IdentityRequest>(), identity.asked)
    }

    @Test
    fun `a grant name that the list does not name is refused before any create or admission call`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service().start(request.copy(shape = shape(listOf("other-grant"))))
        }

        assertEquals("UNKNOWN_GRANT", failed.refusal.code)
        assertEquals(
            "blocked: no grant named other-grant is in sandbox-grants.yaml; " +
                "send a grant name from that file, or send secrets as an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
        assertEquals(emptyList<IdentityRequest>(), identity.asked)
    }

    @Test
    fun `a start with a grant and no identity port is refused, and creates nothing`() {
        val failed = assertThrows(ShapeRefused::class.java) {
            service(identityPort = null).start(request.copy(shape = shape(listOf(GRANT))))
        }

        assertEquals("NO_IDENTITY_PORT", failed.refusal.code)
        assertEquals(
            "blocked: the service has no worker identity port, so a start with a grant creates nothing; " +
                "ask the owner of agent-runtime to set the worker identity port, " +
                "or send secrets as an empty list",
            failed.message,
        )
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        assertEquals(emptyList<AdmissionRequest>(), places.asked)
    }

    @Test
    fun `a marked start with one grant asks the identity for that grant, and keeps it on the sandbox`() {
        val view = service().start(request.copy(signIn = true, shape = shape(listOf(GRANT))))

        assertEquals(listOf(GRANT), identity.asked.single().secrets)
        assertEquals(emptyList<String>(), identity.asked.single().egress)
        assertEquals("worker-${view.id}", cluster.find(view.id)?.spec?.workerIdentityId)
        assertEquals(GRANT, cluster.find(view.id)?.spec?.grant)
    }

    @Test
    fun `a start with one grant logs no header and no Bearer text, and names the grant only by its name`() {
        val logger = LoggerFactory.getLogger(SandboxService::class.java) as Logger
        val lines = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(lines)
        try {
            service().start(request.copy(signIn = true, shape = shape(listOf(GRANT))))
        } finally {
            logger.detachAppender(lines)
        }

        val messages = lines.list.map { it.formattedMessage }
        assertTrue(messages.none { "Bearer" in it || "Authorization" in it }, messages.toString())
    }

    @Test
    fun `a repeated start that names another grant is refused as a changed field`() {
        val service = service()
        service.start(request.copy(signIn = true, shape = shape(listOf(GRANT)), requestKey = "key-a"))

        val changed = assertThrows(RequestKeyChanged::class.java) {
            service.startReporting(
                request.copy(signIn = true, shape = shape(emptyList()), requestKey = "key-a"),
                compareFields = { true },
            )
        }

        assertEquals("grant", changed.field)
    }
}
