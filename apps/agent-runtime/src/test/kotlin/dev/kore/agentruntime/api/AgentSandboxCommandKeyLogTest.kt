package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val SECRET_COMMAND = "echo SECRET-COMMAND-TEXT"
private const val SECRET_KEY = "KEY-SECRET-1"
private const val SECRET_OUTPUT = "SECRET-OUTPUT-TEXT"

private class OutputLeakingCluster(private val inner: ActingCluster) :
    SandboxCluster by inner,
    SandboxActions by inner {
    override fun run(id: String, command: String): CommandResult =
        throw SandboxActionFailed("the output was: $SECRET_OUTPUT", withoutOutput = "atenet-router answered 500.")
}

@ExtendWith(OutputCaptureExtension::class)
class AgentSandboxCommandKeyLogTest {
    private val cluster = ActingCluster()

    @Test
    fun `a failed command writes neither its text, its key nor its output to the log`(output: CapturedOutput) {
        withApi(cluster = OutputLeakingCluster(cluster)) {
            val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id
            val answer = mvc.perform(
                post("/api/v1/agent-sandboxes/$id/commands")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"command": "$SECRET_COMMAND"}""")
                    .header("Idempotency-Key", SECRET_KEY),
            )

            answer.andExpect(status().isBadGateway)
            assertFalse(SECRET_OUTPUT in answer.andReturn().response.contentAsString)
        }

        assertTrue("The sandbox cluster did not do a call" in output.out, output.out)
        assertFalse(SECRET_COMMAND in output.out, output.out)
        assertFalse(SECRET_KEY in output.out, output.out)
        assertFalse(SECRET_OUTPUT in output.out, output.out)
    }
}
