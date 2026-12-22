package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val ACTORS = "/var/lib/ate/actors"
private const val RUNNING = "ACTOR_STATE_RUNNING"
private const val AGENT_USER = "1000:1000"
private const val AGENT_HOME = "/home/agent"
private const val EXITED = "command terminated with exit code "
private const val DETAIL_LIMIT = 300

class RunscChannel(
    private val ate: AteCommand,
    private val kubectl: AteCommand,
    private val settings: AgentRuntimeSettings.Substrate,
) : ActorChannel {
    private val json = JsonMapper.builder().build()

    override fun run(actor: String, command: String): CommandResult {
        val running = running(actor)
        val assignment = running.path("status").path("workerAssignment")
        val home = "$ACTORS/${running.path("metadata").path("uid").asString("")}"
        val answer = kubectl.run(
            listOf(
                "exec", "-n", assignment.path("workerNamespace").asString(""),
                assignment.path("workerPod").asString(""), "-c", "worker", "--",
                "$home/sandbox-assets/gvisor/runsc", "--root=$home/runsc-state",
                "exec", "--user", AGENT_USER, "--cwd", AGENT_HOME, settings.container, "sh", "-c", command,
            ),
        )
        val ran = answer.exit == 0 || answer.stderr.lines().any { it.startsWith(EXITED) }
        if (!ran) {
            val detail = answer.stderr.lines().lastOrNull { it.isNotBlank() }.orEmpty().take(DETAIL_LIMIT)
            throw SubstrateFailed("The command did not reach the actor $actor: $detail. Send it again.")
        }
        val errors = answer.stderr.lines().filterNot { it.startsWith(EXITED) }.joinToString("\n")
        return CommandResult(answer.stdout, errors, answer.exit)
    }

    private fun running(actor: String): JsonNode {
        val first = read(actor)
        if (first.path("status").path("state").asString("") == RUNNING) return first
        val resumed = ate.run(listOf("resume", "actor", actor, "-a", settings.atespace))
        if (resumed.exit != 0) {
            throw SubstrateFailed("The actor $actor did not resume: ${resumed.stderr.take(DETAIL_LIMIT)}")
        }
        return read(actor)
    }

    private fun read(actor: String): JsonNode {
        val answer = ate.run(listOf("get", "actor", actor, "-a", settings.atespace, "-o", "json"))
        if (answer.exit != 0) {
            throw SubstrateFailed("Substrate did not report the actor $actor: ${answer.stderr.take(DETAIL_LIMIT)}")
        }
        return try {
            json.readTree(answer.stdout)
        } catch (_: JacksonException) {
            throw SubstrateFailed("kubectl-ate answered with text that is not JSON for the actor $actor.")
        }
    }
}
