package dev.kore.agentruntime.api

import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxShapeApiTest {
    private fun body(extra: String) =
        """{"suborg":"factory","lane":"a6","product":"agent-runtime","idea":"sandboxes","holder":"session-1",""" +
            """"live":false,$extra}"""

    private fun shape(vcpu: Int) =
        """"shape":{"vcpu":$vcpu,"memoryGiB":5,"egress":[],"secrets":[],"timeLimitHours":24}"""

    @Test
    fun `the API answers 422 with the code of the refusal`() = withApi {
        start(body(shape(vcpu = 8)))
            .refuses(422, "SHAPE_OVER_LIMIT", "blocked: vcpu of the shape is 8; set vcpu from 2 to 7")
        start(body(""""preset":"large""""))
            .refuses(422, "UNKNOWN_PRESET", "blocked: no preset is named large; use one of these presets: writer-4gi")

        assertEquals(0, service.list("factory").size)
    }

    @Test
    fun `a null in egress or secrets answers 400 and creates nothing`() = withApi {
        listOf("egress", "secrets").forEach { field ->
            start(body(shape(vcpu = 3).replace(""""$field":[]""", """"$field":[null]""")))
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(jsonPath("$.message").value(containsString("No list holds a null.")))
        }

        assertEquals(0, service.list("factory").size)
    }

    @Test
    fun `a start with a shape through the API gives the size of the shape`() = withApi {
        start(body(shape(vcpu = 3)))
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.size.name").value("shape"))
            .andExpect(jsonPath("$.size.vcpu").value(3))
    }

    @Test
    fun `a start with a preset through the API gives the size of the preset`() = withApi {
        start(body(""""preset":"writer-4gi""""))
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.size.name").value("writer-4gi"))
            .andExpect(jsonPath("$.size.memoryGiB").value(4))
    }
}
