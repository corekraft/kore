package dev.kore.credentialprovider

import java.time.Clock

private const val MAX_URI_LENGTH = 1024
private val CREDENTIAL_FORM = Regex("ate-secret://kore/([^/]+)/([^/]+)")
private val ACTOR_FORM = Regex("spiffe://substrate-actor\\.local/actor/([^/]+)/sandbox-([^/]+)")
internal val NAME_FORM = Regex("[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
private val LINE_BREAKS = setOf('\r'.code.toByte(), '\n'.code.toByte())
private const val MADE_UP_PREFIX = "made-up-"

class FetchTicket {
    private val lock = Any()
    private var open = true
    private var written = false

    fun close(): Boolean = synchronized(lock) {
        open = false
        written
    }

    fun write(writeLine: (String) -> Unit, line: String) {
        synchronized(lock) {
            if (open) {
                writeLine(line)
                written = true
            }
        }
    }
}

class CredentialProvider(
    private val grants: WorkerGrants,
    private val store: SecretStore,
    private val atespace: String,
    private val clock: Clock,
    private val writeLine: (String) -> Unit,
) {
    init {
        require(NAME_FORM.matches(atespace)) {
            "The atespace \"$atespace\" is not a valid name. Set ${ProviderSettings.ATESPACE} to the name of this Agent Substrate install, with lowercase letters, digits and hyphens."
        }
    }

    fun fetch(
        credentialUri: String,
        actor: String,
        ticket: FetchTicket = FetchTicket(),
        deadline: Deadline = Deadline.unlimited,
    ): FetchResult {
        val trail = DecisionTrail()
        val result = try {
            decide(credentialUri, actor, trail, deadline)
        } catch (refusal: Refusal) {
            FetchResult.Refused(refusal.reason, refusal.fix)
        } catch (outage: Outage) {
            FetchResult.Unavailable(outage.reason, outage.fix)
        } catch (unexpected: UnexpectedPortFault) {
            val exception = unexpected.fault::class.simpleName
            ticket.write(writeLine, trail.line("fault port=${unexpected.port} exception=$exception"))
            throw ProviderFault("${unexpected.port} failed with $exception. Report this fault of the credential provider to Identity.")
                .apply { stackTrace = unexpected.fault.stackTrace }
        }
        ticket.write(writeLine, trail.line(outcomeOf(result)))
        return result
    }

    private fun decide(credentialUri: String, actor: String, trail: DecisionTrail, deadline: Deadline): FetchResult {
        val uri = CredentialUri.parse(credentialUri)
        trail.suborg = uri.suborg
        trail.grantName = uri.grantName
        val sandboxId = sandboxIdOf(actor)
        trail.sandboxId = sandboxId

        val identity = port("WorkerGrants", deadline) { grants.findBySandbox(sandboxId, deadline) }
            ?: throw Refusal(
                "no worker identity holds sandbox-$sandboxId",
                "Ask Identity to issue a worker identity for sandbox-$sandboxId.",
            )
        trail.workerIdentityId = identity.workerIdentityId

        val state = stateAt(identity)
        if (state != IdentityState.ACTIVE) {
            throw Refusal(
                "worker identity ${identity.workerIdentityId} is not active: its state is ${state.word}; its end time is ${identity.endsAt}",
                if (state == IdentityState.UNKNOWN) {
                    "Ask Identity to check the state of worker identity ${identity.workerIdentityId} in Grants. This provider reads only active, revoked and expired."
                } else {
                    "Start a new sandbox with a new sandbox id, which gets a new worker identity."
                },
            )
        }
        if (identity.suborg != uri.suborg) {
            throw Refusal(
                "the URI names suborg ${uri.suborg}, but worker identity ${identity.workerIdentityId} belongs to suborg ${identity.suborg}",
                "Use a URI whose suborg is ${identity.suborg}.",
            )
        }
        if (uri.grantName !in identity.secretNames) {
            throw Refusal(
                "worker identity ${identity.workerIdentityId} holds no grant named ${uri.grantName}",
                "Start a new sandbox that asks for ${uri.grantName}, which the suborg ${uri.suborg} must approve.",
            )
        }

        val stored = port("SecretStore", deadline) { store.read(uri.suborg, uri.grantName, deadline) }
        if (deadline.passed()) {
            throw Outage(
                "the store answered after the fetch reached its time limit",
                "Retry the fetch. The whole fetch has a time limit of 3.5 seconds.",
            )
        }
        val bytes = stored
            ?: throw Refusal(
                "the secret store holds no value for grant ${uri.grantName} in suborg ${uri.suborg}",
                "Set the field value at secret/data/kore-workers/${uri.suborg}/${uri.grantName}. The Secrets product sets the value in the store directly, and its secrets API does not write this path. The value must start with $MADE_UP_PREFIX.",
            )
        if (bytes.isEmpty() || bytes.any { it in LINE_BREAKS }) {
            throw Outage(
                "the stored value for grant ${uri.grantName} is empty or has a line break",
                "Set the field value at secret/data/kore-workers/${uri.suborg}/${uri.grantName} again, with no line break. The Secrets product sets the value in the store directly, and its secrets API does not write this path.",
            )
        }
        if (!bytes.decodeToString().startsWith(MADE_UP_PREFIX)) {
            throw Refusal(
                "the stored value for grant ${uri.grantName} in suborg ${uri.suborg} does not start with $MADE_UP_PREFIX",
                "Set the field value at secret/data/kore-workers/${uri.suborg}/${uri.grantName} to a value that starts with $MADE_UP_PREFIX. The Secrets product sets the value in the store directly, and its secrets API does not write this path.",
            )
        }
        return FetchResult.Value(bytes)
    }

    private fun stateAt(identity: WorkerIdentity): IdentityState =
        if (identity.state == IdentityState.ACTIVE && !clock.instant().isBefore(identity.endsAt)) {
            IdentityState.EXPIRED
        } else {
            identity.state
        }

    private fun sandboxIdOf(actor: String): String {
        val match = ACTOR_FORM.matchEntire(actor) ?: throw Refusal(
            "the actor is not spiffe://substrate-actor.local/actor/<atespace>/sandbox-<sandboxId>",
            "Pass the SPIFFE ID of the sandbox in that form.",
        )
        val (actorAtespace, sandbox) = match.destructured
        if (actorAtespace != atespace) {
            throw Refusal(
                "the actor names atespace $actorAtespace, but this provider serves atespace $atespace",
                "Run the provider for atespace $actorAtespace, or pass an actor of atespace $atespace.",
            )
        }
        return checkName(sandbox, "sandbox ID")
    }

    private fun <T> port(name: String, deadline: Deadline, call: () -> T): T {
        if (deadline.passed()) {
            throw Outage(
                "the fetch reached its time limit before $name was asked",
                "Retry the fetch. The whole fetch has a time limit of 3.5 seconds.",
            )
        }
        return port(name, call)
    }

    private fun <T> port(name: String, call: () -> T): T =
        try {
            call()
        } catch (failure: PortFailure) {
            throw Outage(
                failure.safeReason?.let { "$name failed to answer: $it" } ?: "$name failed to answer",
                failure.fix ?: "Check that $name is up, then retry the fetch.",
            )
        } catch (fault: Exception) {
            throw UnexpectedPortFault(name, fault)
        }

    private class DecisionTrail {
        var sandboxId = "none"
        var workerIdentityId = "none"
        var suborg = "none"
        var grantName = "none"

        fun line(outcome: String): String =
            "credential decision sandboxId=${escaped(sandboxId)} workerIdentityId=${escaped(workerIdentityId)} " +
                "suborg=${escaped(suborg)} grant=${escaped(grantName)} result=$outcome"
    }
}

private class CredentialUri(val suborg: String, val grantName: String) {
    companion object {
        fun parse(text: String): CredentialUri {
            if (text.length > MAX_URI_LENGTH) {
                throw Refusal(
                    "the URI has ${text.length} characters, more than $MAX_URI_LENGTH",
                    "Write the URI as ate-secret://kore/<suborg>/<grant-name>.",
                )
            }
            val match = CREDENTIAL_FORM.matchEntire(text) ?: throw Refusal(
                "the URI is not ate-secret://kore/<suborg>/<grant-name>",
                "Write the URI with that scheme, that host and exactly two path segments, and no port, user data, query, fragment or percent encoding.",
            )
            val (suborg, grantName) = match.destructured
            return CredentialUri(checkName(suborg, "suborg"), checkName(grantName, "grant name"))
        }
    }
}

private fun outcomeOf(result: FetchResult): String = when (result) {
    is FetchResult.Value -> "value"
    is FetchResult.Refused -> "refused reason=\"${escaped(result.reason)}\" fix=\"${escaped(result.fix)}\""
    is FetchResult.Unavailable -> "unavailable reason=\"${escaped(result.reason)}\" fix=\"${escaped(result.fix)}\""
}

internal fun escaped(text: String): String = buildString {
    for (char in text) {
        when {
            char == '\\' -> append("\\\\")
            char == '"' -> append("\\\"")
            char == '\n' -> append("\\n")
            char == '\r' -> append("\\r")
            char.isISOControl() -> append("\\u").append("%04x".format(char.code))
            else -> append(char)
        }
    }
}

private fun checkName(value: String, what: String): String {
    if (!NAME_FORM.matches(value)) {
        throw Refusal(
            "the $what \"$value\" is not a valid name",
            "Use lowercase letters, digits and hyphens, at most 63 characters, starting and ending with a letter or digit.",
        )
    }
    return value
}

internal class Refusal(val reason: String, val fix: String) : RuntimeException(reason)

internal class Outage(val reason: String, val fix: String) : RuntimeException(reason)

class ProviderFault(message: String) : RuntimeException(message)

private class UnexpectedPortFault(val port: String, val fault: Exception) : RuntimeException(port)
