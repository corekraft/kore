package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders

private val settings = AgentRuntimeSettings(
    sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(2, 4), AgentRuntimeSettings.Dimensions(4, 8)),
    warmPool = 0,
    quotas = mapOf("factory" to 5, "full" to 0),
    quotasDefault = 0,
    expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
    links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
    kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
    pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
)

class Api(val mvc: MockMvc, val service: SandboxService)

fun withApi(
    enabled: Boolean = true,
    caller: Caller = Caller("session-1", "factory", emptySet()),
    archive: ArchivePort = ArchivePort { ArchiveResult.Failed("no archive adapter is set") },
    admission: AdmissionPort? = null,
    identity: WorkerIdentityPort? = null,
    cluster: SandboxCluster = FakeSandboxCluster(),
    check: Api.() -> Unit,
) {
    var issued = 0
    val ids = object : SandboxIds {
        override fun next() = "sbx-${++issued}"
    }
    val clock = Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC)
    val service = SandboxService(cluster, settings, clock, ids, archive, admission = admission, identity = identity)
    WebApplicationContextRunner()
        .withConfiguration(
            AutoConfigurations.of(
                JacksonAutoConfiguration::class.java,
                HttpMessageConvertersAutoConfiguration::class.java,
                WebMvcAutoConfiguration::class.java,
            ),
        )
        .withBean(SandboxService::class.java, Supplier { service })
        .withBean(CallerResolver::class.java, Supplier { CallerResolver { caller } })
        .withUserConfiguration(AgentSandboxController::class.java, ApiErrors::class.java)
        .withPropertyValues("agent-runtime.api.enabled=$enabled")
        .run { context -> Api(MockMvcBuilders.webAppContextSetup(context).build(), service).check() }
}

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

class AgentSandboxStartTest {
    @Test
    fun `with agent-runtime api enabled false, POST of api v1 agent-sandboxes answers 404`() = withApi(enabled = false) {
        start().andExpect(status().isNotFound)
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
                    "idea and holder, and the boolean live. The list services, the string preset and the object " +
                    "shape are optional. A shape has vcpu, memoryGiB, egress, secrets and timeLimitHours. No list holds a null.",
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
