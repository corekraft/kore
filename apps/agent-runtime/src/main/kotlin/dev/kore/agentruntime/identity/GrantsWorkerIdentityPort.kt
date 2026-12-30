package dev.kore.agentruntime.identity

import java.io.IOException
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Instant
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

const val GRANT_MISMATCH = "GRANT_MISMATCH"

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
) : WorkerIdentityPort {
    override fun issue(request: IdentityRequest): IdentityAnswer {
        val token = signIn.token()
        val reply = call("POST", ISSUE_PATH, token, workerIdentityBody(request))
        return when (reply.status) {
            200, 201 -> answered(request, reply.body, token)
            401, 403, 409, 422 -> refused(reply, token)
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
                "Grants answered a worker identity that this service cannot read. Nothing started. Check the Grants log, then send the start again.",
            )
        if (identity.state != "active") {
            throw WorkerIdentityUnavailable(
                "Grants answered the worker identity ${identity.workerIdentityId} in state ${identity.state}, not active. " +
                    "Nothing started. Send the start again.",
            )
        }
        if (identity.sandboxId != request.sandboxId || identity.suborg != request.suborg) {
            val undone = undoneBy(identity.workerIdentityId, token)
            return IdentityAnswer.Refused(
                GRANT_MISMATCH,
                "Grants answered the sandbox ${identity.sandboxId} in suborg ${identity.suborg} for a start that asked for " +
                    "sandbox ${request.sandboxId} in suborg ${request.suborg}. Nothing started. $undone Send the start again.",
            )
        }
        if (identity.secrets.toSet() != request.secrets.toSet() || identity.egress.toSet() != request.egress.toSet()) {
            val undone = undoneBy(identity.workerIdentityId, token)
            return IdentityAnswer.Refused(
                GRANT_MISMATCH,
                "Grants answered the secrets ${identity.secrets} for a start that asked for ${request.secrets}. " +
                    "Nothing started. $undone Check the approval of each grant in Grants, then send the start again.",
            )
        }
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

    private fun refused(reply: GrantsReply, token: String): IdentityAnswer.Refused {
        val code = textOf(reply.body, "code").ifBlank { FALLBACK_CODES.getValue(reply.status) }
        val detail = listOf(textOf(reply.body, "detail"), textOf(reply.body, "fix")).filter { it.isNotBlank() }
        val message = "Grants refused the start with status ${reply.status}. ${detail.joinToString(" ")}"
        return IdentityAnswer.Refused(code, scrub(message, token))
    }

    private fun call(method: String, path: String, token: String, body: String?): GrantsReply =
        try {
            transport.send(method, path, token, body)
        } catch (failed: IOException) {
            throw WorkerIdentityUnavailable(
                "Grants did not answer the $method call in time. Check that agent-runtime.grants.base-url is " +
                    "reachable from the service, then send the call again.",
                failed,
            )
        }

    private fun failure(what: String, reply: GrantsReply, token: String, next: String): WorkerIdentityUnavailable {
        val detail = textOf(reply.body, "detail")
        return WorkerIdentityUnavailable(
            scrub("Grants did not $what (status ${reply.status}). $detail $next", token),
        )
    }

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
        val JSON: JsonMapper = JsonMapper.builder().build()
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
