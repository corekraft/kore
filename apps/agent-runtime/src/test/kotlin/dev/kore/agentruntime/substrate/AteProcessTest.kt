package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AteProcessTest {
    private fun process(command: String, endpoint: String = "", tokenFile: String = "") = AteProcess(
        AgentRuntimeSettings.Substrate(
            command = command,
            kubeconfig = "/trial/kubeconfig",
            endpoint = endpoint,
            tokenFile = tokenFile,
        ),
    )

    @Test
    fun `each call names the kubeconfig of Substrate, never the default one`() {
        val answer = process("/bin/echo").run(listOf("get", "actor"))

        assertEquals(AteResult(0, "--kubeconfig /trial/kubeconfig get actor\n", ""), answer)
    }

    @Test
    fun `a set endpoint and token file go with each call`() {
        val answer = process("/bin/echo", "api.invalid:443", "/run/token").run(listOf("get"))

        assertEquals(
            "--kubeconfig /trial/kubeconfig --endpoint api.invalid:443 --token-file /run/token get\n",
            answer.stdout,
        )
    }

    @Test
    fun `a command that cannot run is a failure that says what to set`() {
        val failed = assertThrows(SubstrateFailed::class.java) { process("/nonexistent/kubectl-ate").run(listOf("get")) }

        assertTrue("agent-runtime.substrate.command" in failed.message.orEmpty(), failed.message)
    }
}
