package dev.kore.flags

import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ResourceLoader
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.yaml.snakeyaml.Yaml
import java.security.MessageDigest

enum class Role(val label: String) {
    PLATFORM_AGENT("platform-agent"),
    LANE_AGENT("lane-agent"),
    OPERATOR("operator"),
    APP("app"),
}

data class Caller(val actor: String, val role: Role, val app: String?)

private data class Row(val actor: String, val role: Role, val app: String?, val keyDigest: ByteArray)

@Component
class Callers(
    @Value("\${flag-service.roles-file}") location: String,
    resources: ResourceLoader,
) {
    private val rows: List<Row> =
        resources.getResource(location).inputStream.use { stream ->
            val document = Yaml().load<Map<String, Any?>>(stream) ?: emptyMap()
            val listed = (document["rows"] as? List<*>) ?: emptyList<Any>()
            listed.map { entry ->
                val row = entry as Map<*, *>
                val label = row["role"].toString()
                val actor = row["actor"].toString()
                val app = row["app"]?.toString()
                check(label != Role.APP.label || !app.isNullOrBlank()) {
                    "roles.yaml row $actor has the role app and names no app. Add the field app."
                }
                Row(
                    actor = actor,
                    role = Role.entries.firstOrNull { it.label == label }
                        ?: error("roles.yaml names the unknown role \"$label\"; use one of ${Role.entries.map { it.label }}"),
                    app = app,
                    keyDigest = hexToBytes(row["key_sha256"].toString()),
                )
            }
        }

    fun resolve(authorization: String?): Caller {
        val key = authorization?.removePrefix("Bearer ")?.takeIf { authorization.startsWith("Bearer ") && it.isNotBlank() }
            ?: throw ApiException(
                HttpStatus.UNAUTHORIZED,
                "KEY_MISSING",
                "The call has no key. Send the header Authorization: Bearer <key>.",
            )
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray())
        val row = rows.firstOrNull { MessageDigest.isEqual(it.keyDigest, digest) }
            ?: throw ApiException(
                HttpStatus.UNAUTHORIZED,
                "KEY_UNKNOWN",
                "The service has no roles.yaml row for this key. Ask the flag service owner to add the SHA-256 of the key.",
            )
        return Caller(row.actor, row.role, row.app)
    }

    private fun hexToBytes(hex: String): ByteArray =
        ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}

fun Caller.require(vararg allowed: Role) {
    if (role !in allowed) {
        throw ApiException(
            HttpStatus.FORBIDDEN,
            "ROLE_FORBIDDEN",
            "The role ${role.label} may not make this call. Allowed roles: ${allowed.joinToString { it.label }}.",
            detail = mapOf("role" to role.label, "allowed" to allowed.map { it.label }),
        )
    }
}
