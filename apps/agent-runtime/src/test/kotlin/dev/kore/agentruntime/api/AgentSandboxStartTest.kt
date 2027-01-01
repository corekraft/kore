package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RecordingKubernetesApi
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.CredentialFilter
import dev.kore.agentruntime.sandbox.FakeCredentialFilter
import dev.kore.agentruntime.sandbox.NoResults
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.undercurrent.SandboxReports
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration
import org.springframework.boot.test.context.runner.WebApplicationContextRunner
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders

private fun settings(suspendEnabled: Boolean) = AgentRuntimeSettings(
    sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(2, 4), AgentRuntimeSettings.Dimensions(4, 8)),
    warmPool = 0,
    quotas = mapOf("factory" to 5, "full" to 0, "acme" to 1),
    quotasDefault = 0,
    expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
    links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
    kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
    pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    suspendEnabled = suspendEnabled,
)

class Api(val mvc: MockMvc, val service: SandboxService)

fun withApi(
    flags: FlagSource = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER },
    caller: Caller = Caller("session-1", "factory", emptySet()),
    archive: ArchivePort = ArchivePort { ArchiveResult.Failed("no archive adapter is set") },
    admission: AdmissionPort? = null,
    identity: WorkerIdentityPort? = null,
    cluster: SandboxCluster = FakeSandboxCluster(),
    clock: Clock = Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC),
    notices: ServiceHistory = ServiceHistory(),
    callers: CallerResolver = CallerResolver { caller },
    suspendEnabled: Boolean = false,
    results: ResultsPort? = null,
    credentialFilter: CredentialFilter = FakeCredentialFilter,
    tickets: TicketWork? = null,
    reports: SandboxReports? = null,
    consent: ConsentWork? = null,
    sources: TicketSources? = null,
    grants: () -> Set<String> = { emptySet() },
    check: Api.() -> Unit,
) {
    var issued = 0
    val ids = object : SandboxIds {
        override fun next() = "sbx-${++issued}"
    }
    val configured = settings(suspendEnabled)
    val service = SandboxService(
        cluster, configured, clock, ids, archive, admission = admission, identity = identity, history = notices,
        results = results ?: NoResults,
        credentialFilter = credentialFilter,
        flags = flags,
        grants = grants,
    )
    val runner = WebApplicationContextRunner()
        .withConfiguration(
            AutoConfigurations.of(
                JacksonAutoConfiguration::class.java,
                HttpMessageConvertersAutoConfiguration::class.java,
                WebMvcAutoConfiguration::class.java,
            ),
        )
        .withBean(SandboxService::class.java, Supplier { service })
        .withBean(CallerResolver::class.java, Supplier { callers })
        .withBean(FlagSource::class.java, Supplier { flags })
        .withUserConfiguration(AgentSandboxController::class.java, ConsentController::class.java, ApiErrors::class.java)
    val withTickets = tickets?.let { runner.withBean(TicketWork::class.java, Supplier { it }) } ?: runner
    val withConsent = consent?.let { withTickets.withBean(ConsentWork::class.java, Supplier { it }) } ?: withTickets
    val withSources = sources?.let { withConsent.withBean(TicketSources::class.java, Supplier { it }) } ?: withConsent
    val withReports = reports?.let { withSources.withBean(SandboxReports::class.java, Supplier { it }) } ?: withSources
    withReports
        .run { context ->
            val mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters<DefaultMockMvcBuilder>(PersonRefusalAudit(callers))
                .build()
            Api(mvc, service).check()
        }
}

val off = FlagSource { _, _ -> false }

val ticketWorkFlags = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == TICKET_WORK }

fun startBody(suborg: String = "factory", holder: String = "session-1", lane: String = "a6") =
    """{"suborg":"$suborg","lane":"$lane","product":"agent-runtime","idea":"sandboxes","holder":"$holder","live":false}"""

fun Api.start(body: String = startBody(), requestKey: String? = UUID.randomUUID().toString()): ResultActions {
    val request = post("/api/v1/agent-sandboxes").contentType(MediaType.APPLICATION_JSON).content(body)
    if (requestKey != null) request.header("Idempotency-Key", requestKey)
    return mvc.perform(request)
}

fun ResultActions.refuses(status: Int, code: String, message: String, retry: Boolean = false): ResultActions =
    andExpect(status().`is`(status))
        .andExpect(jsonPath("$.code").value(code))
        .andExpect(jsonPath("$.message").value(message))
        .andExpect(jsonPath("$.retry").value(retry))
        .andExpect(jsonPath("$.detail").isMap)

@ExtendWith(OutputCaptureExtension::class)
class AgentSandboxStartTest {
    @Test
    fun `a start that the cluster does not do answers 502 with a next step for the caller`(output: CapturedOutput) {
        withApi(cluster = failing(retry = true)) {
            start().refuses(
                502,
                "ACTION_FAILED",
                "The sandbox cluster did not do the call. Send the call again. If it fails again, " +
                    "ask the owner of agent-runtime; the service log names the cause.",
                retry = true,
            )
        }

        assertTrue("Run kubectl-ate get actor." in output.out, "the log does not name the cause")
    }

    @Test
    fun `a start that fails for good says that the same call gets the same answer`() {
        withApi(cluster = failing(retry = false)) {
            start().refuses(
                502,
                "ACTION_FAILED",
                "The sandbox cluster did not do the call, and the same call gets the same answer. " +
                    "Ask the owner of agent-runtime; the service log names the cause. " +
                    "If the list of agent sandboxes shows one that you do not want, stop it.",
            )
        }
    }

    @Test
    fun `a failed start that left an agent sandbox behind names it, so that the caller can stop it`() =
        withApi(cluster = failing(retry = false, leftBehind = "sbx-1")) {
            start()
                .refuses(
                    502,
                    "ACTION_FAILED",
                    "The sandbox cluster did not do the call, and it did not confirm that it removed the agent " +
                        "sandbox sbx-1. Stop the agent sandbox sbx-1, then ask the owner of agent-runtime; " +
                        "the service log names the cause.",
                )
                .andExpect(jsonPath("$.detail.id").value("sbx-1"))
        }

    private fun failing(retry: Boolean, leftBehind: String? = null) =
        object : SandboxCluster by FakeSandboxCluster() {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
                throw SandboxActionFailed("Run kubectl-ate get actor.", retry, leftBehind)
        }

    @Test
    fun `with the flag off and no archive adapter, a start still answers 404 STARTS_OFF`() =
        withApi(flags = off, archive = NoArchiveAdapter) {
            start().andExpect(status().isNotFound).andExpect(jsonPath("$.code").value("STARTS_OFF"))
        }

    @Test
    fun `with the flag off, a start answers 404 with the code STARTS_OFF and creates nothing`() = withApi(flags = off) {
        start().refuses(
            404,
            "STARTS_OFF",
            "The flag agent-runtime.sandbox-api is off for this caller, so no agent sandbox starts. " +
                "Ask the owner of agent-runtime to turn the flag on. You can still get, list and stop agent sandboxes.",
        )

        assertEquals(0, service.list("factory").size)
    }

    @Test
    fun `with the flag off, a repeat of a start that succeeded still answers with its agent sandbox`() {
        var on = true
        withApi(flags = FlagSource { _, _ -> on }) {
            start(requestKey = "key-a").andExpect(status().isCreated)
            on = false

            start(requestKey = "key-a").andExpect(status().isCreated).andExpect(jsonPath("$.id").value("sbx-1"))
            start(requestKey = "key-b").andExpect(status().isNotFound).andExpect(jsonPath("$.code").value("STARTS_OFF"))

            assertEquals(1, service.list("factory").size)
        }
    }

    @Test
    fun `with Substrate off, a start for a caller that has the flag answers STARTS_OFF and creates no pod`() {
        val kubernetes = RecordingKubernetesApi()
        val pods = "/api/v1/namespaces/agent-sandboxes/pods?labelSelector=kore.dev%2Fsuborg%3Dfactory"
        kubernetes.answers["GET $pods"] = mapOf("items" to emptyList<Any>())

        withApi(cluster = KubernetesSandboxCluster(kubernetes, settings(false))) {
            start().refuses(
                404,
                "STARTS_OFF",
                "The flag agent-runtime.substrate was off when the service started, so no agent sandbox starts. " +
                    "Ask the owner of agent-runtime to turn it on and restart the service. " +
                    "You can still get, list and stop agent sandboxes.",
            ).andExpect(jsonPath("\$.detail.flag").value("agent-runtime.substrate"))
        }

        assertEquals(emptyList<String>(), kubernetes.calls.filter { it.verb != "GET" }.map { it.verb })
    }

    @Test
    fun `each start reads the flag again, for the caller that starts`() {
        var on = false
        val asked = mutableListOf<Pair<String, String>>()
        val flags = FlagSource { flag, subject ->
            asked += flag to subject
            on
        }
        withApi(flags = flags) {
            start().andExpect(status().isNotFound)
            on = true
            start().andExpect(status().isCreated)
            on = false
            start().andExpect(status().isNotFound)
        }

        assertEquals(List(3) { SANDBOX_API to "session-1" }, asked)
    }

    @Test
    fun `POST with the flag on answers 201 with the view of a held agent sandbox`() = withApi {
        start(requestKey = "key-a")
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.id").value("sbx-1"))
            .andExpect(jsonPath("$.state").value("HELD"))
            .andExpect(jsonPath("$.holder").value("session-1"))
            .andExpect(jsonPath("$.size.memoryGiB").value(4))
            .andExpect(jsonPath("$.startedAt").value("2026-12-22T08:00:00Z"))
            .andExpect(jsonPath("$.links.telemetry").value("https://telemetry.example/factory/sbx-1"))
    }

    @Test
    fun `a repeat of a start gives the stored agent sandbox only to a caller that sees it, and creates none`() = withApi {
        start(requestKey = "key-a").andExpect(status().isCreated)
        start(requestKey = "key-a").andExpect(jsonPath("$.id").value("sbx-1"))
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-2", false, "key-b"))

        start(requestKey = "key-b").refuses(
            404,
            "SANDBOX_NOT_FOUND",
            "The Idempotency-Key belongs to an agent sandbox that this caller cannot see. Send a new Idempotency-Key.",
        )

        assertEquals(2, service.list("factory").size)
    }

    @Test
    fun `with ticket work on, a repeat that changes the lane answers 409 that names the lane`() =
        withApi(flags = ticketWorkFlags) {
            start(requestKey = "key-a").andExpect(status().isCreated)

            start(startBody(lane = "a7"), requestKey = "key-a").refuses(
                409,
                "REQUEST_KEY_CONFLICT",
                "blocked: an earlier start with this Idempotency-Key has another lane; " +
                    "send the first request again unchanged, or send a new Idempotency-Key",
            )

            assertEquals(1, service.list("factory").size)
        }

    @Test
    fun `with ticket work on, a caller who cannot see the sandbox gets the hidden answer, not a conflict`() =
        withApi(flags = ticketWorkFlags) {
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-2", false, "key-b"))

            start(startBody(lane = "a7"), requestKey = "key-b").refuses(
                404,
                "SANDBOX_NOT_FOUND",
                "The Idempotency-Key belongs to an agent sandbox that this caller cannot see. " +
                    "Send a new Idempotency-Key.",
            )

            assertEquals(1, service.list("factory").size)
        }

    @Test
    fun `with ticket work off, a repeat that changes the lane gives the stored agent sandbox`() = withApi {
        start(requestKey = "key-a").andExpect(status().isCreated)

        start(startBody(lane = "a7"), requestKey = "key-a")
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.id").value("sbx-1"))

        assertEquals(1, service.list("factory").size)
    }

    @Test
    fun `a start above the quota answers 429 with the code QUOTA_EXCEEDED and the message of QuotaExceeded`() =
        withApi(caller = Caller("session-1", "full", emptySet())) {
            start(startBody(suborg = "full"))
                .refuses(
                    429,
                    "QUOTA_EXCEEDED",
                    "blocked: quota of 0 agent sandboxes reached for suborg full; " +
                        "archive a sandbox of the suborg or raise the quota in the settings",
                )
                .andExpect(jsonPath("$.detail.quota").value(0))

            assertEquals(0, service.list("full").size)
        }

    @Test
    fun `each refusal has the shape code, message, retry, detail`() = withApi {
        start("""{"suborg":"factory","lane":"a6","product":"agent-runtime","idea":"sandboxes","live":false}""")
            .refuses(
                400,
                "FIELD_INVALID",
                "The body is not a start request. Send a JSON object with the strings suborg, lane, product, " +
                    "idea and holder, and the boolean live. The boolean signIn, the list services, the string preset " +
                    "and the object shape are optional. A shape has vcpu, memoryGiB, egress, secrets and timeLimitHours. No list holds a null.",
            )
        val rule = "Send 1 to 63 characters of letters, digits, -, _ and ., that start and end with a letter or a digit."
        start(requestKey = "-bad")
            .refuses(400, "FIELD_INVALID", "The value of Idempotency-Key is not valid. $rule")
            .andExpect(jsonPath("$.detail.field").value("Idempotency-Key"))
        start(startBody(lane = "a 6")).refuses(400, "FIELD_INVALID", "The value of lane is not valid. $rule")
        start(requestKey = null).refuses(
            400,
            "FIELD_INVALID",
            "The header Idempotency-Key is missing. Send a new key for each new agent sandbox, " +
                "and the same key to repeat a start.",
        )
        start(startBody(holder = "session-2")).refuses(
            403,
            "HOLDER_FORBIDDEN",
            "The caller is session-1, and a start for the holder session-2 needs a steer grant, " +
                "which a start cannot take yet. Send session-1 as holder.",
        )
        start(startBody(suborg = "full"))
            .refuses(400, "FIELD_INVALID", "The caller is in the suborg factory, not full. Send factory as suborg.")

        assertEquals(0, service.list("factory").size + service.list("full").size)
    }
}
