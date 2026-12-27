package dev.kore.grants.api

import dev.kore.grants.decisions.InMemoryPolicyStore
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders

class PoliciesControllerTest {
    private val mockMvc: MockMvc =
        MockMvcBuilders.standaloneSetup(PoliciesController(InMemoryPolicyStore()))
            .setControllerAdvice(ApiErrors())
            .build()

    @Test
    fun `put and read of a policy agree`() {
        putPolicy(PROVIDER, SERVICE, ifMatch = "\"0\"", policy = "approve")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.policy").value("approve"))
            .andExpect(jsonPath("$.version").value(1))

        mockMvc.perform(get(policyPath(PROVIDER, SERVICE)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.policy").value("approve"))
            .andExpect(header().string("ETag", "\"1\""))
    }

    @Test
    fun `read with no policy answers review`() {
        mockMvc.perform(get(policyPath(PROVIDER, SERVICE)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.policy").value("review"))
            .andExpect(jsonPath("$.version").value(0))
            .andExpect(header().string("ETag", "\"0\""))
    }

    @Test
    fun `read with a default policy of the provider answers that policy`() {
        putPolicy(PROVIDER, DEFAULT_SERVICE, ifMatch = "\"0\"", policy = "approve")
            .andExpect(status().isOk())

        mockMvc.perform(get(policyPath(PROVIDER, SERVICE)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.policy").value("approve"))
    }

    @Test
    fun `a bad policy value answers 400`() {
        putPolicy(PROVIDER, SERVICE, ifMatch = "\"0\"", policy = "allow")
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))
            .andExpect(jsonPath("$.fix").exists())
    }

    @Test
    fun `a put with a stale version answers 412 and changes nothing`() {
        putPolicy(PROVIDER, SERVICE, ifMatch = "\"0\"", policy = "approve")
            .andExpect(status().isOk())

        putPolicy(PROVIDER, SERVICE, ifMatch = "\"0\"", policy = "refuse")
            .andExpect(status().isPreconditionFailed())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(412))
            .andExpect(jsonPath("$.retryable").value(true))

        mockMvc.perform(get(policyPath(PROVIDER, SERVICE)))
            .andExpect(jsonPath("$.policy").value("approve"))
            .andExpect(header().string("ETag", "\"1\""))
    }

    @Test
    fun `a put without the header answers 400`() {
        mockMvc.perform(
            put(policyPath(PROVIDER, SERVICE))
                .contentType(MediaType.APPLICATION_JSON)
                .content(policyBody("approve")),
        )
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(400))
    }

    private fun putPolicy(provider: String, service: String, ifMatch: String, policy: String) =
        mockMvc.perform(
            put(policyPath(provider, service))
                .header("If-Match", ifMatch)
                .contentType(MediaType.APPLICATION_JSON)
                .content(policyBody(policy)),
        )

    private fun policyBody(policy: String): String = """{"policy":"$policy"}"""

    private fun policyPath(provider: String, service: String): String = "$APPROVAL_POLICIES/$provider/$service"

    private companion object {
        const val APPROVAL_POLICIES = "/api/v1/approval-policies"
        const val PROVIDER = "provider-a"
        const val SERVICE = "billing"
        const val DEFAULT_SERVICE = "*"
        val PROBLEM_JSON = MediaType.parseMediaType("application/problem+json")
    }
}
