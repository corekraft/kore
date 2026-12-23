package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.result.AppKeyMissing
import dev.kore.agentruntime.result.TicketCalls
import dev.kore.agentruntime.result.WorkPhase
import dev.kore.agentruntime.result.WorkRefused
import dev.kore.agentruntime.result.WorkView
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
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
import org.springframework.web.context.WebApplicationContext
import java.util.function.Supplier

class AgentSandboxWorkTest {
    private val given = mutableListOf<Triple<String, Int, String?>>()
    private var answer: () -> WorkView = { WorkView(7, WorkPhase.WORKING) }

    private fun withRoute(
        flag: Boolean = true,
        caller: Caller = Caller("session-1", "factory", emptySet()),
        check: MockMvc.(String) -> Unit,
    ) = withApi(caller = caller) {
        val id =
            service
                .start(
                    SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true),
                ).id
        val work =
            TicketCalls { sandbox, number, requestKey ->
                given += Triple(sandbox.id, number, requestKey)
                answer()
            }
        WebApplicationContextRunner()
            .withConfiguration(
                AutoConfigurations.of(
                    JacksonAutoConfiguration::class.java,
                    HttpMessageConvertersAutoConfiguration::class.java,
                    WebMvcAutoConfiguration::class.java,
                ),
            ).withBean(SandboxService::class.java, Supplier { service })
            .withBean(CallerResolver::class.java, Supplier { CallerResolver { caller } })
            .withBean(FlagSource::class.java, Supplier { FlagSource { name, _ -> flag && name == SANDBOX_API } })
            .withBean(TicketCalls::class.java, Supplier { work })
            .withUserConfiguration(AgentSandboxWorkController::class.java, ApiErrors::class.java)
            .run { MockMvcBuilders.webAppContextSetup(it as WebApplicationContext).build().check(id) }
    }

    private fun MockMvc.work(
        id: String,
        body: String = """{"ticket": 7}""",
        requestKey: String? = null,
    ): ResultActions =
        perform(
            post("/api/v1/agent-sandboxes/$id/work")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .apply { requestKey?.let { header("Idempotency-Key", it) } },
        )

    @Test
    fun `gives the work of a ticket by its number and answers with the state`() =
        withRoute { id ->
            work(id)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.ticket").value(7))
                .andExpect(jsonPath("$.state").value("WORKING"))

            assertEquals(listOf(Triple(id, 7, null)), given)
        }

    @Test
    fun `gives the work with the request key of the call, and refuses a key that is not valid`() =
        withRoute { id ->
            work(id, requestKey = "retry-1").andExpect(status().isOk)
            work(id, requestKey = "not a key")
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))

            assertEquals(listOf(Triple(id, 7, "retry-1")), given)
        }

    @Test
    fun `gives the work to nobody but the holder`() =
        withRoute(caller = Caller("lead-1", "factory", setOf("sbx-1"))) { id ->
            work(id).refuses(
                403,
                "NOT_THE_HOLDER",
                "Only the holder of the agent sandbox $id gives it a ticket. " +
                    "Ask the holder to send the number, or start an agent sandbox that you hold.",
            )

            assertEquals(emptyList<Any>(), given)
        }

    @Test
    fun `gives no work with the flag off`() =
        withRoute(flag = false) { id ->
            work(id).refuses(
                404,
                "WORK_OFF",
                "The flag agent-runtime.sandbox-api is off for this caller, so no ticket starts. " +
                    "Ask the owner of agent-runtime to turn the flag on.",
            )

            assertEquals(emptyList<Any>(), given)
        }

    @Test
    fun `refuses a ticket that is not a number above zero`() =
        withRoute { id ->
            listOf("""{"ticket": "rm -rf"}""", "{}").forEach { work(id, it).andExpect(status().isBadRequest) }
            work(id, """{"ticket": 0}""")
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))

            assertEquals(emptyList<Any>(), given)
        }

    @Test
    fun `answers a refused ticket with its fixed code and its next step`() =
        withRoute { id ->
            answer = { throw WorkRefused("SANDBOX_NOT_MARKED", "Start an agent sandbox with signIn.") }

            work(id).refuses(409, "SANDBOX_NOT_MARKED", "Start an agent sandbox with signIn.")
        }

    @Test
    fun `names the missing Secret when the key of the App is not there`() =
        withRoute { id ->
            answer = { throw AppKeyMissing("blocked: the Secret agent-runtime-github-app is not mounted") }

            work(id).refuses(503, "APP_KEY_MISSING", "blocked: the Secret agent-runtime-github-app is not mounted")
        }
}
