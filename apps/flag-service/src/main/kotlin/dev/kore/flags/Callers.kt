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
    HOLD_MIRROR("hold-mirror"),
    READER("reader"),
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
            val built = listed.mapIndexed { index, entry ->
                val row = entry as Map<*, *>
                val name = row["actor"]?.toString() ?: "row ${index + 1}"
                for (field in listOf("actor", "role", "key_sha256")) {
                    check(row[field] != null) { "roles.yaml row $name has no field $field. Add the field $field." }
                }
                val digest = row["key_sha256"].toString()
                check(digest.length == 64) {
                    "roles.yaml row $name has a key_sha256 of ${digest.length} characters. Use 64 lower-case hex characters."
                }
                check(digest.all { it in '0'..'9' || it in 'a'..'f' }) {
                    "roles.yaml row $name has a key_sha256 that is not lower-case hex. Use only 0 to 9 and a to f."
                }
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
                    keyDigest = hexToBytes(digest),
                )
            }
            refuseDuplicateDigests(built)
            built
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

    private fun refuseDuplicateDigests(rows: List<Row>) {
        val firstByDigest = HashMap<List<Byte>, Row>()
        for (row in rows) {
            val key = row.keyDigest.toList()
            val first = firstByDigest[key]
            if (first != null) {
                error("roles.yaml rows ${first.actor} and ${row.actor} have the same key_sha256. Give each row its own key.")
            }
            firstByDigest[key] = row
        }
    }

    private fun hexToBytes(hex: String): ByteArray =
        ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}

fun Caller.require(vararg allowed: Role) {
    if (role !in allowed) {
        throw ApiException(
            HttpStatus.FORBIDDEN,
            "ROLE_REFUSED",
            "The role ${role.label} may not make this call. Allowed roles: ${allowed.joinToString { it.label }}.",
            detail = mapOf("role" to role.label, "allowed" to allowed.map { it.label }),
        )
    }
}
