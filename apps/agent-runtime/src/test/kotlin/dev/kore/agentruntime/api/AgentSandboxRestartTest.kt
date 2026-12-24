package dev.kore.agentruntime.api

import com.sun.net.httpserver.HttpServer
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.config.ResultSweep
import dev.kore.agentruntime.config.TicketWorkConfiguration
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.result.GitHubHosts
import dev.kore.agentruntime.result.RelayAnswer
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.ActorChannel
import dev.kore.agentruntime.substrate.FakeAte
import dev.kore.agentruntime.substrate.HistoryFile
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.test.context.runner.WebApplicationContextRunner
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyPairGenerator
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.function.Supplier
import kotlin.io.path.readText
import kotlin.io.path.writeText

private class Server(
    val mvc: MockMvc,
    val service: SandboxService,
    val sweep: () -> Unit,
)

class AgentSandboxRestartTest {
    @TempDir
    lateinit var volume: Path

    @TempDir
    lateinit var mounted: Path

    private val ate = FakeAte()
    private var onRelay: String? = null
    private var puts = 0
    private val appToken = "made-up-" + "installation"
    private var ticketBody = "do it"
    private var holdingStatus = 201
    private var holdingWrites = 0
    private val bearers = mutableListOf<String>()
    private val sentToRelay = mutableListOf<String>()
    private val commands = mutableListOf<String>()

    private val github =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/") { exchange ->
                val path = exchange.requestURI.path
                val ticket =
                    """{"title":"t","body":"$ticketBody","state":"open","labels":[{"name":"product-agent-runtime"}],""" +
                        """"user":{"login":"the-owner","type":"User"}}"""
                exchange.requestHeaders.getFirst("Authorization")?.let { bearers += it }
                if ("/holding/" in path && exchange.requestMethod != "GET") holdingWrites++
                val (code, body) =
                    when {
                        path.endsWith("/access_tokens") -> 201 to """{"token":"$appToken"}"""
                        "/holding/" in path && exchange.requestMethod == "GET" -> 404 to "{}"
                        "/holding/" in path -> holdingStatus to """{"sha":"held"}"""
                        path.endsWith("/commits/main") -> 200 to """{"sha":"${"b".repeat(40)}"}"""
                        "/legacy.tar.gz/" in path -> 200 to "source"
                        path.endsWith("/comments") -> 200 to "[]"
                        else -> 200 to ticket
                    }
                val bytes = body.toByteArray()
                exchange.sendResponseHeaders(code, bytes.size.toLong())
                exchange.responseBody.write(bytes)
                exchange.close()
            }
            start()
        }

    @AfterEach
    fun stop() = github.stop(0)

    private var appId = "11"

    private val relay =
        object : ActorChannel {
            override fun run(
                actor: String,
                command: String,
            ) = CommandResult("", "", 0).also { commands += command }

            override fun exchange(
                actor: String,
                method: String,
                path: String,
                body: ByteArray?,
                answerLimit: Int,
            ): RelayAnswer {
                if (method == "PUT") {
                    puts++
                    sentToRelay += String(body!!)
                    onRelay = """{"state":"working"}"""
                }
                val state = onRelay ?: return RelayAnswer(404, ByteArray(0))
                return RelayAnswer(200, state.toByteArray())
            }
        }

    private fun settings() =
        AgentRuntimeSettings(
            sizes =
                AgentRuntimeSettings.Sizes(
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
            substrate = AgentRuntimeSettings.Substrate(atespace = "trial-space", records = volume.toString()),
            github =
                AgentRuntimeSettings.Github(
                    appId = appId,
                    installationId = "22",
                    holdingRepository = "corekraft/holding",
                    ownerLogin = "the-owner",
                    keyFile = keyFile().toString(),
                ),
        )

    private fun hosts(): GitHubHosts {
        val stub = URI.create("http://${github.address.hostString}:${github.address.port}")
        return GitHubHosts(stub, stub)
    }

    private fun keyFile(): Path {
        val file = mounted.resolve("private-key.pem")
        if (Files.exists(file)) return file
        val key = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair().private
        val kind = "PRIVATE " + "KEY"
        val text = Base64.getMimeEncoder().encodeToString(key.encoded)
        file.writeText("-----BEGIN $kind-----\n$text\n-----END $kind-----\n")
        return file
    }

    private val holder = Caller("session-1", "factory", emptySet())

    private fun serve(life: Server.() -> Unit) {
        val settings = settings()
        val clock = Clock.fixed(Instant.parse("2026-12-23T08:00:00Z"), ZoneOffset.UTC)
        val cluster = SubstrateSandboxCluster(ate, settings.substrate, SandboxRecordFiles(volume), relay)
        val history = ServiceHistory(HistoryFile(volume.resolve("history/history.json")))
        var issued = 0
        val ids =
            object : SandboxIds {
                override fun next() = "sbx-${++issued}"
            }
        var lastRead = ResultsPort { false }
        val service =
            SandboxService(
                cluster,
                settings,
                clock,
                ids,
                NoArchiveAdapter,
                admission = LocalAdmission(),
                history = history,
                results = ResultsPort { lastRead.readLast(it) },
            )
        WebApplicationContextRunner()
            .withConfiguration(
                AutoConfigurations.of(
                    JacksonAutoConfiguration::class.java,
                    HttpMessageConvertersAutoConfiguration::class.java,
                    WebMvcAutoConfiguration::class.java,
                ),
            ).withBean(AgentRuntimeSettings::class.java, Supplier { settings })
            .withBean(GitHubHosts::class.java, Supplier { hosts() })
            .withBean(Clock::class.java, Supplier { clock })
            .withBean(SandboxCluster::class.java, Supplier { cluster })
            .withBean(ServiceHistory::class.java, Supplier { history })
            .withBean(SandboxService::class.java, Supplier { service })
            .withBean(CallerResolver::class.java, Supplier { CallerResolver { holder } })
            .withBean(FlagSource::class.java, Supplier { FlagSource { _, _ -> true } })
            .withUserConfiguration(
                TicketWorkConfiguration::class.java,
                AgentSandboxController::class.java,
                AgentSandboxWorkController::class.java,
                ApiErrors::class.java,
            ).run { context ->
                lastRead = context.getBeanProvider(ResultsPort::class.java).getIfAvailable { ResultsPort { false } }
                val mvc = MockMvcBuilders.webAppContextSetup(context as WebApplicationContext).build()
                Server(mvc, service) { context.getBean(ResultSweep::class.java).sweep() }.life()
            }
    }

    private fun Server.marked() =
        service
            .start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true))
            .id

    private fun Server.ticket(id: String): ResultActions =
        mvc.perform(
            post("/api/v1/agent-sandboxes/$id/work")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"ticket": 7}"""),
        )

    private fun startedThenStopped(): String {
        var id = ""
        serve {
            id = marked()
            ticket(id).andExpect(status().isOk).andExpect(jsonPath("$.state").value("WORKING"))
        }
        return id
    }

    @Test
    fun `after a stop in the middle of a ticket, work that is lost reads interrupted, with no second start`() {
        val id = startedThenStopped()
        onRelay = null

        serve {
            sweep()

            ticket(id)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.state").value("INTERRUPTED"))
                .andExpect(jsonPath("$.refusal").value("RELAY_HOLDS_NO_WORK"))
            mvc
                .perform(get("/api/v1/agent-sandboxes?suborg=factory"))
                .andExpect(jsonPath("$.notices.length()").value(1))
        }

        assertEquals(1, puts)
    }

    @Test
    fun `after a stop in the middle of a ticket, work that ended reads done, with its link`() {
        val id = startedThenStopped()
        onRelay = """{"state":"ended","changes":[{"path":"a","mode":"100644","content":"dGV4dA=="}]}"""

        serve {
            sweep()

            ticket(id)
                .andExpect(jsonPath("$.state").value("DONE"))
                .andExpect(jsonPath("$.link").value("https://github.com/corekraft/holding/commit/held"))
        }

        assertEquals(1, puts)
    }

    @Test
    fun `a stop of a marked agent sandbox takes the finished result of its ticket before the delete`() {
        var notices = ""

        serve {
            val id = marked()
            ticket(id).andExpect(jsonPath("$.state").value("WORKING"))
            onRelay = """{"state":"ended","changes":[{"path":"a","mode":"100644","content":"dGV4dA=="}]}"""
            service.stop(id)
            notices = mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory")).andReturn().response.contentAsString
        }

        assertTrue(holdingWrites > 0, "The finished result never went to the holding repository")
        assertTrue("sbx-1 is deleted, because it was stopped" in notices, notices)
        assertFalse("The last results were not read." in notices, notices)
    }

    @Test
    fun `answers that GitHub is unreachable, with the address and the ranges, when the connect fails`() {
        github.stop(0)

        serve {
            ticket(marked())
                .andExpect(status().isBadGateway)
                .andExpect(jsonPath("$.code").value("GITHUB_UNREACHABLE"))
                .andExpect(jsonPath("$.message", containsString("at 127.0.0.1")))
                .andExpect(jsonPath("$.message", containsString("140.82.112.0/20")))
        }

        assertEquals(0, puts)
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `puts the token of the App in no log and no answer, also when the holding write fails`(output: CapturedOutput) {
        holdingStatus = 500
        var answers = ""

        serve {
            val id = marked()
            ticket(id)
            onRelay = """{"state":"ended","changes":[{"path":"a","mode":"100644","content":"dGV4dA=="}]}"""
            sweep()
            answers = ticket(id).andReturn().response.contentAsString +
                mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory")).andReturn().response.contentAsString
        }

        assertTrue("Bearer $appToken" in bearers, "The token never went to GitHub")
        assertTrue("is taken later" in output.all, output.all)
        assertFalse(appToken in output.all + answers, "The token of the App is in a log or in an answer")
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `says at start whether the App id and the installation id are set`(output: CapturedOutput) {
        appId = ""

        serve {}

        assertTrue("GitHub App id set: no" in output.all, output.all)
        assertTrue("GitHub installation id set: yes" in output.all, output.all)
    }

    @Test
    fun `puts the text of a ticket in no command line`() {
        ticketBody = "text-of-the-ticket"

        serve { ticket(marked()).andExpect(jsonPath("$.state").value("WORKING")) }

        assertTrue(ticketBody in sentToRelay.single(), "The ticket text never reached the relay")
        assertEquals(emptyList<String>(), (commands + ate.calls).filter { ticketBody in it })
    }

    @Test
    fun `refuses a new ticket while the stored state is damaged, and leaves the file as it is`() {
        val file = volume.resolve("work/work.json")
        Files.createDirectories(file.parent)
        file.writeText("{")

        serve {
            ticket(marked())
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_STATE_DAMAGED"))
        }

        assertEquals(0 to "{", puts to file.readText())
    }
}
