package dev.kore.agentruntime.api

import com.nimbusds.jwt.JWTClaimsSet
import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import java.util.Base64

private const val SANDBOXES = "/api/v1/agent-sandboxes"
private const val PERSON = "made-up-person"
private const val PERSON_CLIENT = "kore-terminal"

private val person = PersonValues(PERSON_CLIENT, PERSON)

private fun personToken(change: JWTClaimsSet.Builder.() -> Unit = {}) = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(PERSON)
    change()
}

private fun Api.sandbox(signIn: Boolean = true) =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = signIn)).id

private fun terminal(id: String) =
    get("$SANDBOXES/$id/terminal").header("Sec-WebSocket-Key", Base64.getEncoder().encodeToString(ByteArray(16)))

private fun Api.with(token: String, request: MockHttpServletRequestBuilder): ResultActions =
    mvc.perform(request.header("Authorization", "Bearer $token"))

@ExtendWith(OutputCaptureExtension::class)
class AgentSandboxPersonTest {
    private val cluster = ActingCluster()

    @Test
    fun `the person reads a marked agent sandbox by its id`(output: CapturedOutput) =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken(), get("$SANDBOXES/$id"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.signIn").value(true))

            assertFalse(PERSON in output.all, output.all)
        }

    @Test
    fun `the person reads no agent sandbox without the mark`() = withRealm(person = person, cluster = cluster) {
        val id = sandbox(signIn = false)

        with(personToken(), get("$SANDBOXES/$id")).refuses(
            403,
            "SANDBOX_NOT_MARKED",
            "The agent sandbox $id is not marked for sign-in, so a person has no right in it. " +
                "Send the id of a marked agent sandbox.",
        )
    }

    @Test
    fun `the person opens no terminal in an agent sandbox without the mark`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox(signIn = false)

            with(personToken(), terminal(id))
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_MARKED"))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `does not read a failed token check as a caller that is not the person`() {
        val callers = PlatformTokenCallers({ error("made-up decoder failure") }, person)
        val request = MockHttpServletRequest().apply { addHeader("Authorization", "Bearer made-up") }

        assertThrows(IllegalStateException::class.java) { callers.isPerson(request) }
    }

    @Test
    fun `another sub opens no terminal`() = withRealm(person = person, cluster = cluster) {
        val id = sandbox()

        with(personToken { subject("made-up-second-person") }, terminal(id))
            .andExpect(status().isForbidden)
            .andExpect(jsonPath("$.code").value("PERSON_REFUSED"))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @ParameterizedTest(name = "refuses the token of the person to {0}")
    @ValueSource(strings = ["list", "start", "stop", "suspend", "resume", "run a command"])
    fun onlyReadAndTerminal(action: String) = withRealm(person = person, cluster = cluster) {
        val id = sandbox()
        val one = "$SANDBOXES/$id"
        val request = when (action) {
            "list" -> get(SANDBOXES).param("suborg", "factory")
            "start" -> post(SANDBOXES).contentType(MediaType.APPLICATION_JSON).content(startBody())
                .header("Idempotency-Key", "made-up-key")
            "stop" -> delete(one)
            "suspend" -> post("$one/suspend")
            "resume" -> post("$one/resume")
            else -> post("$one/commands").contentType(MediaType.APPLICATION_JSON).content("""{"command": "id"}""")
        }

        with(personToken(), request).refuses(
            403,
            "PERSON_NOT_ALLOWED",
            "The token is of a person. A person only reads a marked agent sandbox by its id and opens its " +
                "terminal. Send each other call with the token of an agent client.",
        )

        assertEquals(emptyList<String>(), cluster.done)
        assertEquals(listOf(id), service.list("factory").map { it.id })
        assertEquals("HELD", service.get(id) {}.state.name)
    }

    @ParameterizedTest(name = "refuses a token of the client of the person with {0}")
    @ValueSource(strings = ["another sub", "no sub", "a kore_suborg"])
    fun notThePerson(case: String) = withRealm(person = person, cluster = cluster) {
        val id = sandbox()
        val sent = when (case) {
            "another sub" -> personToken { subject("made-up-second-person") }
            "no sub" -> personToken { subject(null) }
            else -> personToken { claim("kore_suborg", "factory") }
        }
        val message = if (case == "a kore_suborg") {
            "The token of a person holds no claim kore_suborg, and this one does. " +
                "Ask identity-lead to remove the claim from the client of the person."
        } else {
            "This person has no right on an agent sandbox. Sign in as the person that agent-runtime admits, " +
                "or ask the owner of agent-runtime to set that person."
        }

        with(sent, get("$SANDBOXES/$id")).refuses(403, "PERSON_REFUSED", message)
    }

    @Test
    fun `the subject of the person under another client is not the person`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken { claim("azp", "kore-cli") }, get("$SANDBOXES/$id"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
        }

    @Test
    fun `an agent token with the subject of the person stays an agent of its own suborg`() =
        withRealm(person = person, cluster = cluster) {
            val id = sandbox()
            val agent = token {
                claim("azp", "judge")
                claim("kore_suborg", "elsewhere")
                subject(PERSON)
            }

            with(agent, get("$SANDBOXES/$id")).andExpect(status().isNotFound)
        }

    @ParameterizedTest(name = "with an empty person subject, a token with {0} is refused")
    @ValueSource(strings = ["the sub of the person", "an empty sub", "no sub"])
    fun emptySubject(case: String) =
        withRealm(person = PersonValues(PERSON_CLIENT, ""), cluster = cluster) {
            val id = sandbox()
            val sent = when (case) {
                "the sub of the person" -> personToken()
                "an empty sub" -> personToken { subject("") }
                else -> personToken { subject(null) }
            }

            with(sent, get("$SANDBOXES/$id"))
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("PERSON_REFUSED"))
        }

    @Test
    fun `with the caller check off for the client of the person, the person is refused`() =
        withRealm(onlyFor = "lane-writer", person = person, cluster = cluster) {
            val id = sandbox()

            with(personToken(), get("$SANDBOXES/$id"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
        }
}
