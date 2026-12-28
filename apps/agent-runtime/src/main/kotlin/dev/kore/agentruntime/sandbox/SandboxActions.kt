package dev.kore.agentruntime.sandbox

import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream

const val NO_TERMINALS =
    "blocked: this cluster opens no terminal in an agent sandbox; ask the owner of agent-runtime"

interface SandboxTerminal : Closeable {
    val accept: String
    val fromSandbox: InputStream
    val toSandbox: OutputStream
}

data class CommandResult(val stdout: String, val stderr: String, val exitCode: Int)

interface SandboxActions {
    fun refuseSuspendIfMarked(id: String) {}

    fun suspend(id: String)

    fun resume(id: String)

    fun run(id: String, command: String): CommandResult

    fun terminal(
        id: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean = false,
    ): SandboxTerminal =
        throw SandboxActionUnavailable(NO_TERMINALS)
}

internal fun isDefect(failed: RuntimeException): Boolean = when (failed) {
    is SandboxActionFailed, is NoSignOutAdapter, is SandboxSignInFailed, is WorkerNotRevoked, is SandboxNotFound -> false
    else -> true
}

internal class Trace(failed: Throwable) : RuntimeException(failed.javaClass.name, failed.cause?.let(::Trace)) {
    init {
        stackTrace = failed.stackTrace
        failed.suppressed.forEach { addSuppressed(Trace(it)) }
    }
}

internal fun withoutOutput(failed: RuntimeException): String? = when (failed) {
    is SandboxActionFailed -> failed.withoutOutput
    is NoSignOutAdapter, is SandboxSignInFailed, is WorkerNotRevoked, is SandboxNotFound -> failed.message
    else -> failed.javaClass.simpleName
}

open class SandboxActionFailed(
    message: String,
    val retry: Boolean = true,
    val leftBehind: String? = null,
    val mayHaveRun: Boolean = false,
    val withoutOutput: String = message,
) : RuntimeException(message)

class ActorNotListening(
    message: String,
    retry: Boolean,
    mayHaveRun: Boolean,
    withoutOutput: String,
) : SandboxActionFailed(message, retry = retry, mayHaveRun = mayHaveRun, withoutOutput = withoutOutput)

class SandboxActionUnavailable(
    message: String = "blocked: this cluster cannot suspend or resume an agent sandbox; stop the agent sandbox instead",
) : RuntimeException(message)

class NotMarkedForAPerson(val id: String) : RuntimeException(
    "The agent sandbox $id is not marked for sign-in, so a person has no right in it. " +
        "Send the id of a marked agent sandbox.",
)

class SandboxMarked(val id: String, noArchive: Boolean = false) : RuntimeException(
    "blocked: the agent sandbox $id is marked for sign-in, so no agent client runs a command or opens a " +
        "terminal in it" + if (noArchive) {
        ". The service starts no agent sandbox without signIn until the owner of agent-runtime sets an archive " +
            "adapter; get, list or stop this one"
    } else {
        "; start an agent sandbox without signIn to run commands, or get, list or stop this one"
    },
)

private const val TERMINAL_SESSIONS = "agent-runtime.substrate.terminal-sessions"

private const val AFTER_A_CLOSE = "Send the call again after a terminal of the service closes, or ask the owner of " +
    "agent-runtime to raise $TERMINAL_SESSIONS."

class TerminalsFull(val limit: Int, person: Boolean = false) : RuntimeException(
    when {
        person -> "blocked: this service has $limit terminals open, for all callers. $AFTER_A_CLOSE"
        limit > 0 -> "blocked: no terminal slot is free for agent clients. The number of terminal slots for agent " +
            "clients is $limit. $AFTER_A_CLOSE"
        else -> "blocked: $TERMINAL_SESSIONS leaves agent clients no terminal slot, so a new call cannot succeed. " +
            "Ask the owner of agent-runtime to raise it."
    },
)

internal const val NEW_MARKED_SANDBOX = "starts a new marked agent sandbox. Then attach to the new one with its id."

private const val NOT_STOPPED = "is not stopped yet, because its archive is not confirmed"
private const val NOT_HELD = "is not held by a caller any more"

class SandboxNotHeld(val id: String, state: SandboxState, person: Boolean = false) : RuntimeException(
    "blocked: the agent sandbox $id " + when {
        state == SandboxState.ARCHIVING && person ->
            "$NOT_STOPPED. The agent client that held it sends the stop again, then $NEW_MARKED_SANDBOX"
        state == SandboxState.ARCHIVING -> "$NOT_STOPPED; send the stop again"
        person -> "$NOT_HELD. The agent client that held it $NEW_MARKED_SANDBOX"
        else -> "$NOT_HELD; start a new one"
    },
)
