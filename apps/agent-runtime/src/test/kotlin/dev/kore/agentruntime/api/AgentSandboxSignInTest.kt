package dev.kore.agentruntime.api

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.FakeAte
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxSignInTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()

    private fun cluster() = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    )

    @Test
    fun `a start marked for sign-in shows the mark, and a suspend of it is refused`() = withApi(cluster = cluster()) {
        start(startBody().dropLast(1) + ""","signIn":true}""")
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.signIn").value(true))

        mvc.perform(post("/api/v1/agent-sandboxes/sbx-1/suspend")).refuses(
            422,
            "ACTION_NOT_AVAILABLE",
            "blocked: the agent sandbox sbx-1 is marked for sign-in, and a suspend writes its memory to a " +
                "snapshot; leave it running, or stop it",
        )

        assertEquals(emptyList<String>(), ate.calls.filter { it.startsWith("suspend") })
    }

    @Test
    fun `a start with no field signIn is not marked, and its holder suspends it`() = withApi(cluster = cluster()) {
        start().andExpect(status().isCreated).andExpect(jsonPath("$.signIn").value(false))

        mvc.perform(post("/api/v1/agent-sandboxes/sbx-1/suspend")).andExpect(status().isOk)
    }
}
