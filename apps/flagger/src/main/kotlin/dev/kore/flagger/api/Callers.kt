package dev.kore.flagger.api

import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.ResourceLoader
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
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

private data class ClientRow(val client: String, val role: Role, val group: String?)

@Component
class Callers(
    @Value("\${flag-service.roles-file}") location: String,
    resources: ResourceLoader,
    private val tokenDecoder: JwtDecoder?,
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

    private val clientRows: Map<String, ClientRow> =
        resources.getResource(location).inputStream.use { stream ->
            val document = Yaml().load<Map<String, Any?>>(stream) ?: emptyMap()
            val listed = (document["clients"] as? List<*>) ?: emptyList<Any>()
            val built = listed.mapIndexed { index, entry ->
                val row = entry as Map<*, *>
                val name = row["client"]?.toString() ?: "row ${index + 1}"
                for (field in listOf("client", "role")) {
                    check(row[field] != null) { "roles.yaml clients row $name has no field $field. Add the field $field." }
                }
                val label = row["role"].toString()
                ClientRow(
                    client = row["client"].toString(),
                    role = Role.entries.firstOrNull { it.label == label }
                        ?: error("roles.yaml clients row $name names the unknown role \"$label\"; use one of ${Role.entries.map { it.label }}"),
                    group = row["group"]?.toString(),
                )
            }
            val duplicate = built.groupBy { it.client }.values.firstOrNull { it.size > 1 }
            check(duplicate == null) {
                "roles.yaml clients rows name the client ${duplicate?.first()?.client} twice. Keep one row for each client."
            }
            built.associateBy { it.client }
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
        if (row != null) {
            return Caller(row.actor, row.role, row.app)
        }
        val decoder = tokenDecoder
        if (decoder != null && key.count { it == '.' } == 2) {
            return callerOfToken(decoder, key)
        }
        throw ApiException(
            HttpStatus.UNAUTHORIZED,
            "KEY_UNKNOWN",
            "The service has no roles.yaml row for this key. Ask the flag service owner to add the SHA-256 of the key.",
        )
    }

    private fun callerOfToken(decoder: JwtDecoder, token: String): Caller {
        val jwt = try {
            decoder.decode(token)
        } catch (refused: BadJwtException) {
            throw ApiException(
                HttpStatus.UNAUTHORIZED,
                "KEY_UNKNOWN",
                "The token is not valid for the flag service: its signature, its expiry or its issuer fails. Ask the realm for a new token from the issuer in flag-service.keycloak-tokens.issuer.",
            )
        } catch (unreadable: JwtException) {
            throw ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "KEY_SET_UNREACHABLE",
                "The flag service could not read the key set of the realm. Check that flag-service.keycloak-tokens.jwk-set-uri is reachable from the service, then retry.",
                retry = true,
            )
        }
        val client = jwt.getClaimAsString("azp") ?: jwt.getClaimAsString("client_id")
            ?: throw ApiException(
                HttpStatus.UNAUTHORIZED,
                "KEY_UNKNOWN",
                "The token names no client. Ask the realm for a token with the azp claim of a client in roles.yaml.",
            )
        val mapping = clientRows[client]
            ?: throw ApiException(
                HttpStatus.UNAUTHORIZED,
                "KEY_UNKNOWN",
                "The service has no clients row for the client $client. Add a row for it to the clients list of roles.yaml.",
            )
        val group = mapping.group
        if (group != null) {
            val groups = jwt.getClaimAsStringList("groups").orEmpty().map { it.trimStart('/') }
            if (group !in groups) {
                throw ApiException(
                    HttpStatus.FORBIDDEN,
                    "ROLE_REFUSED",
                    "The client $client gives the role ${mapping.role.label} only to a member of the group $group. Add the person to the group in Keycloak.",
                    detail = mapOf("role" to mapping.role.label, "group" to group),
                )
            }
        }
        return Caller(client, mapping.role, null)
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
