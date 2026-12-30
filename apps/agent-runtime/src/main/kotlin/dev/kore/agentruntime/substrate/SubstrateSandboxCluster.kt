package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.Refusal
import dev.kore.agentruntime.grpcCodeOf
import dev.kore.agentruntime.sandbox.ActorFault
import dev.kore.agentruntime.sandbox.ActorNotListening
import dev.kore.agentruntime.sandbox.SandboxTerminal
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.NO_TERMINALS
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SignInChanged
import dev.kore.agentruntime.sandbox.withoutOutput
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.work.WorkRelay
import java.nio.file.Files
import java.time.Instant
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class AteResult(val exit: Int, val stdout: String, val stderr: String, val timedOut: Boolean = false)

fun interface AteCommand {
    fun run(arguments: List<String>): AteResult
}

fun interface ActorChannel {
    fun run(actor: String, command: String): CommandResult

    fun install(actor: String, command: String): CommandResult = run(actor, command)

    fun awaitListening(actor: String) {}

    fun awaitResumed(actor: String) {}

    fun terminal(
        actor: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean = false,
    ): SandboxTerminal =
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
private const val INSTALL = "/usr/bin/python3 -I /usr/local/lib/kore/install_claude.py"
private const val INSTALL_DETAIL_LIMIT = 600
private const val ACTOR_PREFIX = "sandbox-"
private const val INSTALLER_REFUSES_FOR_NOW = 1
private const val NO_INSTALLER_FILE = 2
private const val INSTALLER_REFUSES_FOR_GOOD = 3
private const val NOT_RUNNABLE = 126
private const val NO_PYTHON = 127
private val IMAGE_EXITS = listOf(NO_INSTALLER_FILE, NOT_RUNNABLE, NO_PYTHON)
private val LASTING_INSTALL_EXITS = IMAGE_EXITS + INSTALLER_REFUSES_FOR_GOOD
private val SIGNAL_EXITS = 129..192
private const val NOT_INSTALLED = "Claude Code is not installed in the new agent sandbox, so the start fails."
private const val NO_ROUTE =
    "blocked: no command route to an agent sandbox is set, so no command runs; ask the owner of agent-runtime"
private const val NOT_FOUND = "code = NotFound"
private const val ALREADY_EXISTS = "code = AlreadyExists"
private const val DEFAULT_SIZE_NAME = "standard"
private const val CRASHED = "ACTOR_STATE_CRASHED"
private const val SUSPENDING = "ACTOR_STATE_SUSPENDING"
private const val SUSPENDED = "ACTOR_STATE_SUSPENDED"
private val LASTING = listOf("PermissionDenied", "Unauthenticated", "InvalidArgument", "FailedPrecondition", "NotFound")

internal fun actorOf(id: String): String = "$ACTOR_PREFIX$id"

private data class GrantRule(val grant: String?, val uri: String?) {
    companion object {
        val NONE = GrantRule(null, null)
    }
}

class SubstrateSandboxCluster(
    private val ate: AteCommand,
    private val settings: AgentRuntimeSettings.Substrate,
    private val records: SandboxRecordFiles,
    private val channel: ActorChannel = ActorChannel { _, _ -> throw SandboxActionUnavailable(NO_ROUTE) },
    private val resumeWaits: () -> Boolean = { false },
) : SandboxCluster, SandboxActions {
    private val log = LoggerFactory.getLogger(SubstrateSandboxCluster::class.java)

    override fun refuseSuspendIfMarked(id: String) {
        if (records.get(id)?.spec?.signIn == true) {
            throw SandboxActionUnavailable(
                "blocked: the agent sandbox $id is marked for sign-in, and a suspend writes its memory to a " +
                    "snapshot; leave it running, or stop it",
            )
        }
    }

    override fun suspend(id: String) {
        refuseSuspendIfMarked(id)
        change("suspend", "suspend the actor", id)
    }

    override fun resume(id: String) {
        confine(actorOf(id), ruleOf(id))
        change("resume", "start the actor", id)
        if (resumeWaits()) awaitAfterResume(id)
    }

    private fun awaitAfterResume(id: String) {
        try {
            channel.awaitResumed(actorOf(id))
        } catch (lost: SubstrateFailed) {
            val said = "The agent sandbox did not take a connection after its resume."
            throw ActorNotListening(
                "$said ${lost.message}",
                retry = lost.retry,
                mayHaveRun = lost.mayHaveRun,
                withoutOutput = "$said ${lost.withoutOutput}",
            ).apply { addSuppressed(lost) }
        }
    }

    override fun run(id: String, command: String): CommandResult {
        val name = actorOf(id)
        requirePolicy(name, ruleOf(id))
        return channel.run(name, command)
    }

    override fun terminal(
        id: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean,
    ): SandboxTerminal {
        val actor = actorOf(id)
        requirePolicy(actor, ruleOf(id))
        return channel.terminal(actor, name, key, rows, cols, person)
    }

    private fun change(verb: String, action: String, id: String) {
        val name = actorOf(id)
        val answer = ask(verb, name)
        if (answer.exit != 0) throw failed(action, name, answer)
    }

    private val json = JsonMapper.builder().build()
    private val egress = EgressPolicy.listed()

    private fun ruleOf(spec: SandboxSpec?): GrantRule {
        val grant = spec?.grant ?: return GrantRule.NONE
        return GrantRule(grant, EgressPolicy.credentialUri(spec.suborg, grant))
    }

    private fun ruleOf(id: String): GrantRule = ruleOf(records.get(id)?.spec)

    fun workRelay(): WorkRelay? =
        (channel as? RouterChannel)?.let { RouterWorkRelay(it) { id -> requirePolicy(actorOf(id), ruleOf(id)) } }

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
        create(spec, holder, startedAt, null)

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant, files: SandboxFiles?): SandboxRecord {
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
                runState = before?.runState ?: record.runState,
                runVersion = before?.runVersion ?: record.runVersion,
                runRequestId = before?.runRequestId,
            )
        }
        val started = record.copy(startedAt = stored.startedAt, lastActiveAt = stored.lastActiveAt)
        var ours = false
        try {
            ours = actor(spec.id) == null
            if (ours) ours = make(name)
            confine(name, ruleOf(spec), kept = !ours)
            val resumed = ask("resume", name)
            if (resumed.exit != 0) throw failed("start the actor", name, resumed)
            install(spec.id, kept = !ours, ruleOf(spec))
            files?.let { SandboxFileWriter(spec.id, ended = ours) { command -> run(spec.id, command) }.write(it) }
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

    private fun install(id: String, kept: Boolean, rule: GrantRule) {
        requirePolicy(actorOf(id), rule, kept)
        val done = try {
            channel.awaitListening(actorOf(id))
            channel.install(actorOf(id), INSTALL)
        } catch (lost: SubstrateFailed) {
            val again = if (lost.retry) " Send the start again." else ""
            throw SubstrateFailed(
                "$NOT_INSTALLED ${lost.message}$again",
                lost.retry,
                withoutOutput = "$NOT_INSTALLED ${lost.withoutOutput}$again",
            ).apply { addSuppressed(lost) }
        }
        if (done.exitCode == 0) return
        val printed = done.stderr.ifBlank { done.stdout }.lines()
        val said = printed.lastOrNull { it.isNotBlank() && !it.startsWith("[relay:") }?.take(INSTALL_DETAIL_LIMIT)
        val reason = when {
            done.exitCode < 0 || done.exitCode in SIGNAL_EXITS -> signalReason(done.exitCode)
            hidesOutputOf(id) -> hiddenInstallerReason(done.exitCode, "Traceback (" in done.stderr)
            done.exitCode in IMAGE_EXITS -> "${said ?: "The installer gave no reason."} ${imageReason()}"
            done.exitCode == INSTALLER_REFUSES_FOR_GOOD ->
                said ?: "The installer gave no reason. Ask the owner of agent-runtime."
            said != null && done.exitCode == INSTALLER_REFUSES_FOR_NOW && "Traceback (" !in done.stderr -> said
            else ->
                "The installer ended with exit code ${done.exitCode}. It said: ${said ?: "nothing"}. ${retryReason()}"
        }
        throw SubstrateFailed(
            "$NOT_INSTALLED $reason",
            retry = done.exitCode !in LASTING_INSTALL_EXITS,
            withoutOutput = "$NOT_INSTALLED ${withheldReason(done.exitCode, "Traceback (" in done.stderr)}",
        )
    }

    private fun withheldReason(exitCode: Int, traceback: Boolean): String {
        val withheld = "The installer ended with exit code $exitCode, and its printed text is left out of this message."
        return when {
            exitCode < 0 || exitCode in SIGNAL_EXITS -> signalReason(exitCode)
            exitCode in IMAGE_EXITS -> "$withheld ${imageReason()}"
            exitCode == INSTALLER_REFUSES_FOR_NOW && !traceback -> "$withheld ${downloadReason()}"
            exitCode == INSTALLER_REFUSES_FOR_GOOD -> "$withheld ${pinReason()}"
            else -> "$withheld ${retryReason()}"
        }
    }

    private fun hiddenInstallerReason(exit: Int, traceback: Boolean): String {
        val hidden = "Its output is not shown for a marked agent sandbox."
        return when {
            exit in IMAGE_EXITS ->
                "The name is ${Refusal.INSTALLER_CANNOT_RUN.word}. The installer could not run (exit code $exit). " +
                    "${imageReason()} $hidden"
            exit == INSTALLER_REFUSES_FOR_GOOD ->
                "The name is ${Refusal.INSTALLER_REFUSED.word}. The installer refused (exit code $exit). " +
                    "$hidden ${pinReason()}"
            exit == INSTALLER_REFUSES_FOR_NOW && !traceback ->
                "The name is ${Refusal.INSTALLER_FAILED.word}. The installer ended with exit code $exit. " +
                    "$hidden ${downloadReason()}"
            else ->
                "The name is ${Refusal.INSTALLER_FAILED.word}. The installer ended with exit code $exit. " +
                    "$hidden ${retryReason()}"
        }
    }

    private fun downloadReason(): String =
        "The download host may answer later, the egress list of agent-runtime may not permit its host, " +
            "or the disk of the agent sandbox may be full. Check each, then start a new agent sandbox."

    private fun pinReason(): String =
        "The installer refuses the download for good: a redirect, a download with no Content-Length, a sha256 " +
            "that is not the pinned one, or a download host that has no release for the version and platform in " +
            "claude-release.json; check them against the releases of Claude Code. Do not start this agent " +
            "sandbox; ask the owner of agent-runtime."

    private fun signalReason(exitCode: Int): String =
        "A signal ended the installer (exit code $exitCode). Try again. If a signal ends it again, " +
            "check that an agent sandbox of the actor template ${settings.template} has enough free memory."

    private fun imageReason(): String =
        "Check that the image of the actor template ${settings.template} holds " +
            "/usr/local/lib/kore/install_claude.py and python3."

    private fun retryReason(): String =
        "Try again. If the same exit code comes back, check the installer in the image of the actor template " +
            "${settings.template}, or ask the owner of agent-runtime."

    private fun confine(name: String, rule: GrantRule, kept: Boolean = true) {
        val manifest = Files.createTempFile("egress-", ".json")
        try {
            Files.writeString(manifest, egress.manifest(settings.atespace, rule.grant, rule.uri))
            val made = askPolicy("create", name, "-f", manifest.toString())
            if (made.exit != 0 && ALREADY_EXISTS !in made.stderr) {
                throw failed("create the egress policy of the actor", name, made, afterFailedCall(name, kept))
            }
        } finally {
            Files.deleteIfExists(manifest)
        }
        requirePolicy(name, rule, kept)
    }

    private fun requirePolicy(name: String, rule: GrantRule = GrantRule.NONE, kept: Boolean = true) {
        val live = askPolicy("get", name, "-o", "json")
        if (live.exit != 0) {
            throw failed("report the egress policy of the actor", name, live, afterFailedCall(name, kept))
        }
        val wrong = when {
            live.stdout.isBlank() -> "The actor $name has no egress policy"
            egress.isHeldBy(parsed(live, name, afterFailedCall(name, kept)), rule.grant, rule.uri) -> return
            else -> "The egress policy of the actor $name is not the one that sandbox-egress-hosts.txt and " +
                "sandbox-grants.yaml give"
        }
        throw SubstrateFailed("$wrong, so the service starts nothing in it. ${afterRefusal(name, kept)}", retry = false)
    }

    private fun afterRefusal(name: String, kept: Boolean): String =
        if (kept) {
            "Run kubectl-ate get egress-policy $name -a ${settings.atespace} to read it. " +
                "Then stop the agent sandbox and start a new one."
        } else {
            "The service deletes the actor that this start made, so no command can read its policy after that. " +
                "Check what else writes egress policies in the atespace ${settings.atespace}, and that " +
                "sandbox-egress-hosts.txt of this service is current. Then send the start again."
        }

    private fun askPolicy(verb: String, name: String, vararg rest: String): AteResult =
        ate.run(listOf(verb, "egress-policy", name, "-a", settings.atespace) + rest)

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
        val unconfirmed = "Substrate did not confirm that the actor $name is deleted; it can still " +
            "be there. Stop the agent sandbox $id; SandboxNotFound then means that no actor remains."
        val left = "${failure.message} $unconfirmed"
        val withheld = "${withoutOutput(failure) ?: failure.javaClass.simpleName} $unconfirmed"
        throw SubstrateFailed(left, retry = false, leftBehind = id, withoutOutput = withheld)
            .apply { addSuppressed(failure) }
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

    override fun suborgs(): Set<String> = records.all().map { it.spec.suborg }.toSet()

    override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord =
        records.update(id) { it.copy(state = state, holder = holder) } ?: throw SandboxNotFound(id)

    override fun remember(record: SandboxRecord) {
        records.update(record.spec.id) {
            it.copy(
                lastActiveAt = record.lastActiveAt,
                endedBy = record.endedBy,
                earlyArchive = record.earlyArchive,
                runState = record.runState,
                runVersion = record.runVersion,
                runRequestId = record.runRequestId,
            )
        }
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

    private fun actor(id: String): JsonNode? {
        val name = actorOf(id)
        val answer = ask("get", name, "-o", "json")
        if (answer.exit == 0) return parsed(answer, name)
        if (NOT_FOUND in answer.stderr) return null
        throw failed("report the actor", name, answer)
    }

    private fun ask(verb: String, name: String?, vararg rest: String): AteResult =
        ate.run(listOfNotNull(verb, "actor", name) + listOf("-a", settings.atespace) + rest)

    private fun parsed(answer: AteResult, name: String, next: String = lookAt(name)): JsonNode =
        try {
            json.readTree(answer.stdout)
        } catch (_: JacksonException) {
            throw SubstrateFailed("kubectl-ate answered with text that is not JSON. $next")
        }

    private fun afterFailedCall(name: String, kept: Boolean): String =
        if (kept) {
            "Run kubectl-ate get egress-policy $name -a ${settings.atespace}, and check that the service may " +
                "create and get egress policies there."
        } else {
            "Check that the service may create and get egress policies in the atespace ${settings.atespace}, " +
                "then send the start again."
        }

    private fun failed(action: String, name: String, answer: AteResult, next: String = lookAt(name)): SubstrateFailed {
        val retry = LASTING.none { "code = $it" in answer.stderr }
        if (hidesOutputOfActor(name)) {
            if (answer.timedOut) {
                return SubstrateFailed(
                    "Substrate did not $action. The name is ${Refusal.SUBSTRATE_CALL_FAILED.word}. kubectl-ate gave no " +
                        "answer in ${settings.timeoutSeconds} seconds. Its output is not shown for a marked agent sandbox. " +
                        "Try again. If it happens again, check that the Substrate API answers, or set " +
                        "agent-runtime.substrate.timeout-seconds to a longer time. $next",
                    retry,
                )
            }
            return SubstrateFailed(
                "Substrate did not $action. The name is ${Refusal.SUBSTRATE_CALL_FAILED.word}, and the gRPC code is " +
                    "${grpcCodeOf(answer.stderr)}. Its output is not shown for a marked agent sandbox. $next",
                retry,
            )
        }
        val detail = answer.stderr.lines().lastOrNull { it.isNotBlank() }.orEmpty().take(DETAIL_LIMIT)
        return SubstrateFailed("Substrate did not $action: $detail. $next", retry)
    }

    private fun hidesOutputOfActor(name: String): Boolean =
        name.startsWith(ACTOR_PREFIX) && hidesOutputOf(name.removePrefix(ACTOR_PREFIX))

    private fun hidesOutputOf(id: String): Boolean =
        try {
            records.get(id)?.spec?.signIn != false
        } catch (unreadable: SubstrateFailed) {
            log.warn("The name is {}: {}", Refusal.RECORD_UNREADABLE.word, unreadable.withoutOutput)
            true
        }

    private fun lookAt(name: String): String {
        val target = if (name.startsWith("sandbox-")) " $name" else ""
        return "Run kubectl-ate get actor$target -a ${settings.atespace} to see what is there."
    }
}
