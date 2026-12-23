package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.ActorFault
import dev.kore.agentruntime.sandbox.SandboxTerminal
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.NO_TERMINALS
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SignInChanged
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Instant
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class AteResult(val exit: Int, val stdout: String, val stderr: String)

fun interface AteCommand {
    fun run(arguments: List<String>): AteResult
}

fun interface ActorChannel {
    fun run(actor: String, command: String): CommandResult

    fun terminal(actor: String, name: String, key: String, rows: Int, cols: Int): SandboxTerminal =
        throw SandboxActionUnavailable(NO_TERMINALS)
}

class SubstrateFailed(
    message: String,
    retry: Boolean = true,
    leftBehind: String? = null,
    mayHaveRun: Boolean = false,
    withoutOutput: String = message,
) : SandboxActionFailed(message, retry, leftBehind, mayHaveRun, withoutOutput)

private const val DETAIL_LIMIT = 300
private const val NO_ROUTE =
    "blocked: no command route to an agent sandbox is set, so no command runs; ask the owner of agent-runtime"
private const val NOT_FOUND = "code = NotFound"
private const val ALREADY_EXISTS = "code = AlreadyExists"
private const val DEFAULT_SIZE_NAME = "standard"
private const val CRASHED = "ACTOR_STATE_CRASHED"
private const val SUSPENDING = "ACTOR_STATE_SUSPENDING"
private const val SUSPENDED = "ACTOR_STATE_SUSPENDED"
private val LASTING = listOf("PermissionDenied", "Unauthenticated", "InvalidArgument", "FailedPrecondition", "NotFound")

class SubstrateSandboxCluster(
    private val ate: AteCommand,
    private val settings: AgentRuntimeSettings.Substrate,
    private val records: SandboxRecordFiles,
    private val channel: ActorChannel = ActorChannel { _, _ -> throw SandboxActionUnavailable(NO_ROUTE) },
) : SandboxCluster, SandboxActions {
    private val log = LoggerFactory.getLogger(SubstrateSandboxCluster::class.java)

    override fun suspend(id: String) {
        if (records.get(id)?.spec?.signIn == true) {
            throw SandboxActionUnavailable(
                "blocked: the agent sandbox $id is marked for sign-in, and a suspend writes its memory to a " +
                    "snapshot; leave it running, or stop it",
            )
        }
        change("suspend", "suspend the actor", id)
    }

    override fun resume(id: String) = change("resume", "start the actor", id)

    override fun run(id: String, command: String): CommandResult = channel.run(actorOf(id), command)

    private fun change(verb: String, action: String, id: String) {
        val name = actorOf(id)
        val answer = ask(verb, name)
        if (answer.exit != 0) throw failed(action, name, answer)
    }

    private val json = JsonMapper.builder().build()

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
        requireSupported(spec)
        val name = actorOf(spec.id)
        val size = SandboxSize(spec.size.name, settings.vcpu, settings.memoryGiB)
        val state = if (holder == null) SandboxState.WARM else SandboxState.HELD
        val record = SandboxRecord(spec.copy(size = size), state, holder, startedAt, startedAt)
        val stored = records.write(spec.id) { before ->
            if (before?.state == SandboxState.ARCHIVING) throw SandboxNotHeld(spec.id, SandboxState.ARCHIVING)
            if (before != null && before.spec.signIn != spec.signIn) throw SignInChanged()
            record.copy(
                spec = record.spec.copy(requestKey = null),
                startedAt = before?.startedAt ?: startedAt,
                lastActiveAt = before?.lastActiveAt ?: startedAt,
                unfinished = before?.unfinished ?: true,
            )
        }
        val started = record.copy(startedAt = stored.startedAt, lastActiveAt = stored.lastActiveAt)
        var ours = false
        try {
            ours = actor(spec.id) == null
            if (ours) ours = make(name)
            val resumed = ask("resume", name)
            if (resumed.exit != 0) throw failed("start the actor", name, resumed)
            records.update(spec.id) { it.copy(spec = it.spec.copy(requestKey = spec.requestKey), unfinished = false) }
                ?: records.put(started)
        } catch (failure: RuntimeException) {
            if (ours) discard(spec.id, failure)
            throw failure
        }
        return started
    }

    private fun make(name: String): Boolean {
        val made = ask("create", name, "--template", settings.template)
        if (made.exit == 0) return true
        if (ALREADY_EXISTS in made.stderr) return false
        throw failed("create the actor", name, made)
    }

    private fun discard(id: String, failure: RuntimeException) {
        val name = actorOf(id)
        val answer = try {
            ask("delete", name)
        } catch (lost: RuntimeException) {
            failure.addSuppressed(lost)
            null
        }
        if (answer != null && (answer.exit == 0 || NOT_FOUND in answer.stderr)) {
            records.remove(id)
            return
        }
        val left = "${failure.message} Substrate did not confirm that the actor $name is deleted; it can still " +
            "be there. Stop the agent sandbox $id; SandboxNotFound then means that no actor remains."
        throw SubstrateFailed(left, retry = false, leftBehind = id).apply { addSuppressed(failure) }
    }

    override fun find(id: String): SandboxRecord? {
        val record = records.get(id) ?: return null
        if (actor(id) != null) return record
        if (!record.spec.signIn) records.remove(id)
        return null
    }

    override val keepsRecords = true

    override fun list(suborg: String): List<SandboxRecord> {
        val present = actors()
        return records.all().filter { it.spec.suborg == suborg && actorOf(it.spec.id) in present }
    }

    override fun lost(suborg: String): List<SandboxRecord> {
        val marked = records.all().filter { it.spec.suborg == suborg && it.spec.signIn }
        if (marked.isEmpty()) return emptyList()
        val present = actors()
        return marked.filter { actorOf(it.spec.id) !in present && confirmedGone(it.spec.id) }
    }

    private fun confirmedGone(id: String): Boolean =
        try {
            actor(id) == null
        } catch (unanswered: SubstrateFailed) {
            log.warn(
                "The agent sandbox {} is not in the list of actors, and Substrate does not report its actor, " +
                    "so it does not end now. The next sweep asks again: {}",
                id,
                unanswered.withoutOutput,
            )
            false
        }

    private fun actors(): Set<String> {
        val name = "every actor"
        val answer = ask("get", null, "-o", "json")
        if (answer.exit != 0) throw failed("list the actors", name, answer)
        return parsed(answer, name).path("actors").values()
            .map { it.path("metadata").path("name").asString("") }
            .toSet()
    }

    override fun unreadable(): List<String> = records.unreadable()

    override fun unrecorded(): List<String> {
        val present = actors()
        val named = (records.all().map { it.spec.id } + records.unreadable()).map(::actorOf)
        val left = present - named.toSet()
        return if (left.isEmpty()) emptyList() else left.intersect(actors()).sorted()
    }

    override fun suborgs(): Set<String> = records.all().map { it.spec.suborg }.toSet()

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord =
        records.update(id) { it.copy(state = state, holder = holder) } ?: throw SandboxNotFound(id)

    override fun remember(record: SandboxRecord) {
        records.update(record.spec.id) { it.copy(lastActiveAt = record.lastActiveAt, endedBy = record.endedBy, earlyArchive = record.earlyArchive) }
    }

    override fun delete(id: String) {
        val name = actorOf(id)
        val answer = ask("delete", name)
        if (answer.exit != 0 && NOT_FOUND !in answer.stderr) throw failed("delete the actor", name, answer)
        records.remove(id)
    }

    override fun runEnded(id: String): Boolean = stateOf(id) == CRASHED

    override fun fault(id: String): ActorFault? = when (stateOf(id)) {
        CRASHED -> ActorFault.CRASHED
        SUSPENDING, SUSPENDED -> ActorFault.SUSPENDED
        else -> null
    }

    private fun stateOf(id: String): String? = actor(id)?.path("status")?.path("state")?.asString("")

    private fun requireSupported(spec: SandboxSpec) {
        if (spec.services.isNotEmpty()) {
            throw AdmissionRefused(
                "SERVICES_NOT_AVAILABLE",
                "blocked: an agent sandbox on Substrate has no services yet; send the start with no services",
            )
        }
        val asked = spec.size
        val template = asked.vcpu == settings.vcpu && asked.memoryGiB == settings.memoryGiB
        if (asked.name != DEFAULT_SIZE_NAME && !template) {
            throw AdmissionRefused(
                "SHAPE_NOT_AVAILABLE",
                "blocked: an agent sandbox on Substrate has the size of its actor template; send the start " +
                    "with no preset, no shape and live false",
            )
        }
    }

    private fun actorOf(id: String): String = "sandbox-$id"

    private fun actor(id: String): JsonNode? {
        val name = actorOf(id)
        val answer = ask("get", name, "-o", "json")
        if (answer.exit == 0) return parsed(answer, name)
        if (NOT_FOUND in answer.stderr) return null
        throw failed("report the actor", name, answer)
    }

    private fun ask(verb: String, name: String?, vararg rest: String): AteResult =
        ate.run(listOfNotNull(verb, "actor", name) + listOf("-a", settings.atespace) + rest)

    private fun parsed(answer: AteResult, name: String): JsonNode =
        try {
            json.readTree(answer.stdout)
        } catch (_: JacksonException) {
            throw SubstrateFailed("kubectl-ate answered with text that is not JSON. ${lookAt(name)}")
        }

    private fun failed(action: String, name: String, answer: AteResult): SubstrateFailed {
        val detail = answer.stderr.lines().lastOrNull { it.isNotBlank() }.orEmpty().take(DETAIL_LIMIT)
        val retry = LASTING.none { "code = $it" in answer.stderr }
        return SubstrateFailed(
            "Substrate did not $action: $detail. ${lookAt(name)}",
            retry,
            withoutOutput = "Substrate did not $action. ${lookAt(name)}",
        )
    }

    private fun lookAt(name: String): String {
        val target = if (name.startsWith("sandbox-")) " $name" else ""
        return "Run kubectl-ate get actor$target -a ${settings.atespace} to see what is there."
    }
}
