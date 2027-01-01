package dev.kore.agentruntime.identity

import java.io.IOException
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Instant
import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

const val GRANT_MISMATCH = "GRANT_MISMATCH"
const val GRANT_SUBORG_FIXED = "GRANT_SUBORG_FIXED"
const val IDENTITY_NOT_ACTIVE = "IDENTITY_NOT_ACTIVE"

class WorkerIdentityUnavailable(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

fun interface GrantsSignIn {
    fun token(): String
}

internal val NO_GRANTS_SIGN_IN = GrantsSignIn {
    throw WorkerIdentityUnavailable(
        "No sign-in for Grants is wired yet. The Grants sign-in of the agent-runtime service is not built. " +
            "It reads its client from agent-runtime.grants.client-id. Nothing started. " +
            "Unset agent-runtime.grants.base-url, or wait for that sign-in.",
    )
}

data class GrantsReply(val status: Int, val body: String)

fun interface GrantsTransport {
    fun send(method: String, path: String, token: String, body: String?): GrantsReply
}

class GrantsWorkerIdentityPort(
    private val transport: GrantsTransport,
    private val signIn: GrantsSignIn,
    private val clientId: String,
    private val fixedSuborg: String,
) : WorkerIdentityPort {
    private val log = LoggerFactory.getLogger(GrantsWorkerIdentityPort::class.java)

    init {
        require(clientId.isNotBlank()) {
            "The Grants port has no client id. Set agent-runtime.grants.client-id to the client id of the service in the realm of Grants."
        }
        require(fixedSuborg.isNotBlank()) {
            "The Grants port has no fixed suborg. Set agent-runtime.grants.suborg to the suborg in which this service starts agent sandboxes, for example acme."
        }
    }

    override fun issue(request: IdentityRequest): IdentityAnswer {
        if (request.suborg != fixedSuborg) {
            return IdentityAnswer.Refused(
                GRANT_SUBORG_FIXED,
                "This service signs in to Grants for the suborg `$fixedSuborg` only, and the start asked for the suborg " +
                    "`${request.suborg}`. Nothing started. Send the start with the suborg `$fixedSuborg`.",
            )
        }
        val token = signIn.token()
        val reply = call(
            "POST",
            ISSUE_PATH,
            token,
            workerIdentityBody(request.copy(requestedBy = clientId)),
            " ${holdNote(request)}",
        )
        if (reply.status != 200 && reply.status != 201 && codeOf(reply) in SERVICE_FAULT_CODES) {
            throw serviceFault(reply, token)
        }
        return when (reply.status) {
            200, 201 -> answered(request, reply.body, token)
            401, 403 -> throw serviceFault(reply, token)
            409, 422 -> refused(reply, token)
            else -> throw failure("issue the worker identity", reply, token, "Nothing started. Send the start again.")
        }
    }

    override fun revoke(workerIdentityId: String) {
        revokeWith(workerIdentityId, signIn.token())
    }

    private fun revokeWith(workerIdentityId: String, token: String) {
        val path = ISSUE_PATH + "/" + URLEncoder.encode(workerIdentityId, StandardCharsets.UTF_8)
        val reply = call("DELETE", path, token, null)
        if (reply.status != 204) {
            throw failure(
                "revoke the worker identity $workerIdentityId",
                reply,
                token,
                "The agent sandbox stays until it is revoked. Send the stop again.",
            )
        }
    }

    private fun answered(request: IdentityRequest, body: String, token: String): IdentityAnswer {
        val identity = identityOf(body)
            ?: throw WorkerIdentityUnavailable(
                "Grants answered a worker identity that this service cannot read. Nothing started here. ${holdNote(request)} " +
                    "Check the Grants log, then send the start again.",
            )
        if (identity.sandboxId != request.sandboxId || identity.suborg != request.suborg) {
            log.error(
                "Grants answered the worker identity {} for the sandbox {} in suborg {}, which this start did not ask for. " +
                    "This service did not revoke it. Ask the owner of Grants to read the log.",
                identity.workerIdentityId,
                identity.sandboxId,
                identity.suborg,
            )
            return IdentityAnswer.Refused(GRANT_MISMATCH, OTHER_AGENT_SANDBOX_MESSAGE)
        }
        if (identity.state != "active") {
            val undone = undoneBy(identity.workerIdentityId, token)
            return IdentityAnswer.Refused(
                IDENTITY_NOT_ACTIVE,
                "Grants answered the worker identity ${identity.workerIdentityId} in state ${identity.state}, not active. " +
                    "Nothing started. $undone Start the agent sandbox again with a new Idempotency-Key.",
            )
        }
        val egressDiffers = identity.egress.toSet() != request.egress.toSet()
        val secretsDiffer = identity.secrets.toSet() != request.secrets.toSet()
        if (egressDiffers || secretsDiffer) {
            val undone = undoneBy(identity.workerIdentityId, token)
            val differing = listOfNotNull(
                "the egress ${identity.egress} for a start that asked for ${request.egress}".takeIf { egressDiffers },
                "the secrets ${identity.secrets} for a start that asked for ${request.secrets}".takeIf { secretsDiffer },
            ).joinToString(" and ")
            return IdentityAnswer.Refused(
                GRANT_MISMATCH,
                "Grants answered $differing. Nothing started. $undone Check the approval of the names in Grants, " +
                    "then send the start again.",
            )
        }
        log.info(
            "Grants issued the worker identity {} for the sandbox {} held by {}",
            identity.workerIdentityId,
            request.sandboxId,
            request.requestedBy,
        )
        return IdentityAnswer.Issued(identity.workerIdentityId, identity.egress, identity.secrets, identity.expiresAt)
    }

    private fun undoneBy(workerIdentityId: String, token: String): String =
        try {
            revokeWith(workerIdentityId, token)
            "Grants revoked the worker identity $workerIdentityId."
        } catch (failed: WorkerIdentityUnavailable) {
            "Grants did not revoke the worker identity $workerIdentityId, so it ends at its end time. " +
                "Ask the owner of Grants to revoke it."
        }

    private fun refused(reply: GrantsReply, token: String): IdentityAnswer {
        val detail = listOf(textOf(reply.body, "detail"), textOf(reply.body, "fix")).filter { it.isNotBlank() }
        val message = "Grants refused the start with status ${reply.status}. ${detail.joinToString(" ")}"
        return IdentityAnswer.Refused(codeOf(reply), scrub(message, token))
    }

    private fun serviceFault(reply: GrantsReply, token: String): WorkerIdentityUnavailable {
        val code = scrub(codeOf(reply), token)
        log.error(
            "Grants refused the service with status {} and code {}. That is a fault of the sign-in or the client of " +
                "agent-runtime, not of the start. Check the client in Grants, then send the start again.",
            reply.status,
            code,
        )
        return WorkerIdentityUnavailable(
            "Grants refused the service, not the start (status ${reply.status}, code $code). Nothing started. " +
                "Ask the owner of agent-runtime to check its client in Grants, then send the start again.",
        )
    }

    private fun codeOf(reply: GrantsReply): String =
        textOf(reply.body, "code").ifBlank { FALLBACK_CODES[reply.status] ?: "GRANTS_STATUS_${reply.status}" }

    private fun call(method: String, path: String, token: String, body: String?, unanswered: String = ""): GrantsReply =
        try {
            transport.send(method, path, token, body)
        } catch (failed: IOException) {
            throw WorkerIdentityUnavailable(
                "Grants did not answer the $method call in time. Check that agent-runtime.grants.base-url is " +
                    "reachable from the service, then send the call again.$unanswered",
                failed,
            )
        }

    private fun failure(what: String, reply: GrantsReply, token: String, next: String): WorkerIdentityUnavailable {
        val detail = textOf(reply.body, "detail")
        return WorkerIdentityUnavailable(
            scrub("Grants did not $what (status ${reply.status}). $detail $next", token),
        )
    }

    private fun holdNote(request: IdentityRequest): String =
        "Grants may hold a worker identity until ${request.expiresAt}. " +
            "The same start with the same Idempotency-Key takes it up again unless the service has restarted. " +
            "After a `SANDBOX_CONFLICT` answer, send a new Idempotency-Key."

    private fun identityOf(body: String): Answered? =
        runCatching {
            val node = JSON.readTree(body)
            Answered(
                workerIdentityId = node.path("workerIdentityId").asString(),
                sandboxId = node.path("sandboxId").asString(),
                suborg = node.path("suborg").asString(),
                state = node.path("state").asString(),
                egress = node.path("egress").values().map { it.asString() },
                secrets = node.path("secrets").values().map { it.asString() },
                expiresAt = Instant.parse(node.path("expiresAt").asString()),
            )
        }.getOrNull()?.takeIf { it.workerIdentityId.isNotBlank() && it.sandboxId.isNotBlank() && it.suborg.isNotBlank() }

    private class Answered(
        val workerIdentityId: String,
        val sandboxId: String,
        val suborg: String,
        val state: String,
        val egress: List<String>,
        val secrets: List<String>,
        val expiresAt: Instant,
    )

    private companion object {
        const val ISSUE_PATH = "/api/v1/worker-identities"
        const val OTHER_AGENT_SANDBOX_MESSAGE =
            "Grants answered a worker identity for another agent sandbox. Nothing started, and this service did not revoke it. " +
                "Ask the owner of Grants to read the log, then send the start again."
        val JSON: JsonMapper = JsonMapper.builder().build()
        val SERVICE_FAULT_CODES = setOf("BODY_NOT_THE_CALLER", "CALLER_NOT_LISTED")
        val FALLBACK_CODES = mapOf(
            401 to "GRANTS_UNAUTHORIZED",
            403 to "GRANTS_FORBIDDEN",
            409 to "GRANTS_CONFLICT",
            422 to GRANT_NOT_APPROVED,
        )

        fun textOf(body: String, field: String): String =
            runCatching { JSON.readTree(body) }.getOrNull()
                ?.path(field)
                ?.takeIf(JsonNode::isString)
                ?.asString()
                .orEmpty()

        fun scrub(text: String, token: String): String = if (token.isEmpty()) text else text.replace(token, "[token]")
    }
}

internal fun workerIdentityBody(request: IdentityRequest): String =
    JsonMapper.builder().build().writeValueAsString(
        linkedMapOf<String, Any>(
            "sandboxId" to request.sandboxId,
            "suborg" to request.suborg,
            "product" to request.product,
            "lane" to request.lane,
            "idea" to request.idea,
            "requestedBy" to request.requestedBy,
            "egress" to request.egress,
            "secrets" to request.secrets,
            "expiresAt" to request.expiresAt.toString(),
        ),
    )
