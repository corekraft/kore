package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RunscChannelTest {
    private var state = "ACTOR_STATE_RUNNING"
    private val asked = mutableListOf<String>()
    private var answer = AteResult(0, "out\n", "")
    private val executed = mutableListOf<List<String>>()

    private val ate = AteCommand { arguments ->
        asked += arguments.joinToString(" ")
        if (arguments.first() == "resume") {
            state = "ACTOR_STATE_RUNNING"
            return@AteCommand AteResult(0, "", "")
        }
        AteResult(
            0,
            """{"metadata": {"uid": "u-1"}, "status": {"state": "$state",
            "workerAssignment": {"workerNamespace": "pool", "workerPod": "worker-9"}}}""",
            "",
        )
    }

    private val channel = RunscChannel(
        ate,
        { arguments ->
            executed += arguments
            answer
        },
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
    )

    @Test
    fun `a command runs inside the actor through runsc in its worker pod, as the agent user`() {
        answer = AteResult(3, "out\n", "note\ncommand terminated with exit code 3\n")

        assertEquals(CommandResult("out\n", "note\n", 3), channel.run("sandbox-7", "uname -r; exit 3"))

        val actor = "/var/lib/ate/actors/u-1"
        assertEquals(
            listOf(
                listOf(
                    "exec", "-n", "pool", "worker-9", "-c", "worker", "--",
                    "$actor/sandbox-assets/gvisor/runsc", "--root=$actor/runsc-state",
                    "exec", "--user", "1000:1000", "--cwd", "/home/agent", "agent", "sh", "-c", "uname -r; exit 3",
                ),
            ),
            executed,
        )
    }

    @Test
    fun `a suspended actor resumes before the command runs`() {
        state = "ACTOR_STATE_SUSPENDED"

        channel.run("sandbox-7", "true")

        assertTrue("resume actor sandbox-7 -a trial-space" in asked)
        assertEquals(1, executed.size)
    }

    @Test
    fun `a command that did not run is a failure, not an exit code`() {
        answer = AteResult(1, "", "Error from server (NotFound): pods \"worker-9\" not found\n")

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertTrue("pods \"worker-9\" not found" in failed.message.orEmpty())
    }
}
