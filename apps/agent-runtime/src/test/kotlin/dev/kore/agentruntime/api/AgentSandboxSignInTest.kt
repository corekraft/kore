package dev.kore.agentruntime.api

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.FakeAte
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.nio.file.Path
import org.springframework.http.MediaType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxSignInTest {
    private fun suspend(id: String) = post("/api/v1/agent-sandboxes/$id/suspend")
        .header("Idempotency-Key", "key-a")
        .contentType(MediaType.APPLICATION_JSON)
        .content("""{"version": 0}""")

    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()

    private fun cluster() = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    )

    @Test
    fun `a start marked for sign-in shows the mark, and a suspend of it is refused`() = withApi(
        cluster = cluster(),
        suspendEnabled = true,
    ) {
        start(startBody().dropLast(1) + ""","signIn":true}""")
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.signIn").value(true))

        mvc.perform(suspend("sbx-1")).refuses(
            422,
            "ACTION_NOT_AVAILABLE",
            "blocked: the agent sandbox sbx-1 is marked for sign-in, and a suspend writes its memory to a " +
                "snapshot; leave it running, or stop it",
        )

        assertEquals(emptyList<String>(), ate.calls.filter { it.startsWith("suspend") })
    }

    private fun repeatIsRefused(first: Boolean, second: Boolean) = withApi(cluster = cluster()) {
        start(startBody().dropLast(1) + ""","signIn":$first}""", "key-a").andExpect(status().isCreated)
        val calls = ate.calls.filterNot { it.startsWith("get") }

        start(startBody().dropLast(1) + ""","signIn":$second}""", "key-a").refuses(
            409,
            "REQUEST_KEY_CONFLICT",
            "blocked: an earlier start with this Idempotency-Key has another value of signIn; " +
                "send a new Idempotency-Key",
        )

        assertEquals(calls, ate.calls.filterNot { it.startsWith("get") })
        assertEquals(listOf(first), service.list("factory").map { it.signIn })
    }

    @Test
    fun `a repeat that marks an unmarked start is refused, and no agent sandbox is made or changed`() =
        repeatIsRefused(first = false, second = true)

    @Test
    fun `a repeat that drops the mark of a start is refused, and no agent sandbox is made or changed`() =
        repeatIsRefused(first = true, second = false)

    @Test
    fun `a start with no field signIn is not marked, and its holder suspends it`() = withApi(
        cluster = cluster(),
        suspendEnabled = true,
    ) {
        start().andExpect(status().isCreated).andExpect(jsonPath("$.signIn").value(false))

        mvc.perform(suspend("sbx-1")).andExpect(status().isOk)
    }
}
