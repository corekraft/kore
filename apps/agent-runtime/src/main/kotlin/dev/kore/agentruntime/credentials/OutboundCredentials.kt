package dev.kore.agentruntime.credentials

import dev.kore.agentruntime.grants.InterimGrants
import org.slf4j.LoggerFactory

class Refused(message: String) : RuntimeException(message)

private class RedactedHeaders(private val headers: Map<String, String>) : Map<String, String> by headers {
    override fun toString(): String = "headers(${headers.keys.joinToString(", ")})"
}

class OutboundCredentials(private val grants: InterimGrants, private val secrets: SecretsPort) {
    private val log = LoggerFactory.getLogger(OutboundCredentials::class.java)

    fun headersFor(suborg: String, kind: String, target: String): Map<String, String> {
        val secretName = SECRET_NAMES[kind] ?: throw refuse("unknown kind: $kind; use model, git or gh")
        if (!grants.allows(suborg, kind, target)) {
            throw refuse("no grant: $suborg $kind $target; add the grant to interim-grants.yaml, which Identity approves")
        }
        val credential =
            secrets.read(suborg, secretName)
                ?: throw refuse("no secret: $secretName; write $secretName for $suborg through the secrets API")
        return when (kind) {
            "model" -> RedactedHeaders(mapOf("x-api-key" to credential))
            else -> RedactedHeaders(mapOf("Authorization" to "Bearer $credential"))
        }
    }

    private fun refuse(reason: String): Refused {
        log.warn("Outbound credentials refused: {}", reason)
        return Refused(reason)
    }

    override fun toString(): String = "OutboundCredentials"

    private companion object {
        val SECRET_NAMES = mapOf("model" to "model-key", "git" to "git-token", "gh" to "gh-token")
    }
}
