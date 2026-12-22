package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxListTest {
    private val path = "/api/v1/agent-sandboxes"

    @Test
    fun `with the flag off, GET api v1 agent-sandboxes answers 404`() = withApi(enabled = false) {
        mvc.perform(get(path).param("suborg", "factory")).andExpect(status().isNotFound)
    }

    @Test
    fun `the list answers 200 with the views that the caller may see, and no other`() = withApi {
        start(startBody(holder = "session-1"))
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-2", false))

        mvc.perform(get(path).param("suborg", "factory"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.suborg").value("factory"))
            .andExpect(jsonPath("$.sandboxes.length()").value(1))
            .andExpect(jsonPath("$.sandboxes[0].id").value("sbx-1"))
    }

    @Test
    fun `the list takes the query parameter suborg and answers 400 with FIELD_INVALID when it is missing`() = withApi {
        val message = "The query parameter suborg is missing. Call GET $path?suborg=<name>."

        mvc.perform(get(path)).refuses(400, "FIELD_INVALID", message)
        mvc.perform(get(path).param("suborg", " ")).refuses(400, "FIELD_INVALID", message)
        mvc.perform(get(path).param("suborg", "a b")).refuses(
            400,
            "FIELD_INVALID",
            "The value of suborg is not valid. Send 1 to 63 characters of letters, digits, -, _ and ., " +
                "that start and end with a letter or a digit.",
        )
    }
}
