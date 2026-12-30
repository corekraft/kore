package dev.kore.lanes.sandboxask

import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.Path
import java.time.Duration
import java.util.Base64
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class FederatedAgentRuntimeCallerSource(
    private val tokenFile: String,
    private val tokenUrl: String,
    private val clientId: String,
    connectTimeout: Duration,
    private val requestTimeout: Duration,
    private val client: HttpClient = HttpClient.newBuilder().connectTimeout(connectTimeout).build(),
    private val readTokenFile: (String) -> String = { Files.readString(Path.of(it)) },
) : AgentRuntimeCallerSource {
    override fun caller(): AgentRuntimeCaller? {
        if (tokenFile.isBlank()) {
            log.warn(
                "The setting lanes.agent-runtime.token-file is blank, so Lanes cannot exchange the projected token. " +
                    "Set lanes.agent-runtime.token-file to the file that holds the projected ServiceAccount token.",
            )
            return null
        }
        if (tokenUrl.isBlank()) {
            log.warn(
                "The setting lanes.agent-runtime.token-url is blank, so Lanes cannot exchange the projected token. " +
                    "Set lanes.agent-runtime.token-url to the realm platform token URL.",
            )
            return null
        }
        if (clientId.isBlank()) {
            log.warn(
                "The setting lanes.agent-runtime.client-id is blank, so Lanes cannot exchange the projected token. " +
                    "Set lanes.agent-runtime.client-id to the client id of the Lanes service client.",
            )
            return null
        }
        val projectedToken = readToken() ?: return null
        val request =
            try {
                HttpRequest.newBuilder(URI.create(tokenUrl))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(requestTimeout)
                    .POST(HttpRequest.BodyPublishers.ofString(formBody(projectedToken)))
                    .build()
            } catch (failure: IllegalArgumentException) {
                log.warn(
                    "Lanes cannot build the token request for lanes.agent-runtime.token-url $tokenUrl " +
                        "(${failure.javaClass.simpleName}). Set lanes.agent-runtime.token-url to a valid URL.",
                )
                return null
            }
        val response =
            try {
                client.send(request, HttpResponse.BodyHandlers.ofString())
            } catch (failure: IOException) {
                log.warn(
                    "Lanes cannot reach the token URL $tokenUrl (${failure.javaClass.simpleName}). " +
                        "Check the connection to the token URL and the timeout lanes.agent-runtime.token-request-timeout.",
                )
                return null
            } catch (failure: InterruptedException) {
                Thread.currentThread().interrupt()
                log.warn(
                    "The token request to $tokenUrl was interrupted (${failure.javaClass.simpleName}). " +
                        "Check the connection to the token URL and the timeout lanes.agent-runtime.token-request-timeout.",
                )
                return null
            }
        if (response.statusCode() != 200) {
            log.warn(
                "The token URL $tokenUrl answered HTTP ${response.statusCode()}. " +
                    "Check lanes.agent-runtime.token-url, lanes.agent-runtime.client-id and the client assertion.",
            )
            return null
        }
        return callerOf(response.body())
    }

    private fun readToken(): String? {
        val raw =
            try {
                readTokenFile(tokenFile)
            } catch (failure: IOException) {
                log.warn(
                    "Lanes cannot read the projected token file $tokenFile (${failure.javaClass.simpleName}). " +
                        "Check the mount and the read permission of the token file.",
                )
                return null
            } catch (failure: InvalidPathException) {
                log.warn(
                    "The setting lanes.agent-runtime.token-file names an invalid path $tokenFile " +
                        "(${failure.javaClass.simpleName}). Set lanes.agent-runtime.token-file to a valid file path and check the mount.",
                )
                return null
            } catch (failure: SecurityException) {
                log.warn(
                    "Lanes cannot read the projected token file $tokenFile (${failure.javaClass.simpleName}). " +
                        "Check the mount and the read permission of the token file.",
                )
                return null
            }
        val token = raw.trim()
        if (token.isBlank()) {
            log.warn(
                "The projected token file $tokenFile is blank. Check the token projection and the mount of the file.",
            )
            return null
        }
        if (!token.all { it in '!'..'~' }) {
            log.warn(
                "The projected token file $tokenFile holds an invalid token with white space or a non-printable character. " +
                    "Check the token projection and the mount of the file.",
            )
            return null
        }
        return token
    }

    private fun formBody(projectedToken: String): String =
        listOf(
            "grant_type" to "client_credentials",
            "client_id" to clientId,
            "client_assertion_type" to "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            "client_assertion" to projectedToken,
        ).joinToString("&") { (name, value) -> "${encode(name)}=${encode(value)}" }

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)

    private fun callerOf(body: String): AgentRuntimeCaller? {
        val node = readObject(body)
        if (node == null) {
            log.warn(
                "The token URL $tokenUrl answered a body that is not a JSON object. " +
                    "Check lanes.agent-runtime.token-url, lanes.agent-runtime.client-id and the client assertion.",
            )
            return null
        }
        val accessToken = stringClaim(node, "access_token")
        if (accessToken == null) {
            log.warn(
                "The token answer is missing a non-blank string access_token. " +
                    "Check lanes.agent-runtime.token-url, lanes.agent-runtime.client-id and the client assertion.",
            )
            return null
        }
        val claims = claimsOf(accessToken)
        if (claims == null) return null
        val azp = stringClaim(claims, "azp")
        if (azp == null) {
            log.warn(
                "The access_token is missing a non-blank string azp claim. " +
                    "Check the client id and the assertion at lanes.agent-runtime.token-url.",
            )
            return null
        }
        val suborg = stringClaim(claims, "kore_suborg")
        if (suborg == null) {
            log.warn(
                "The access_token is missing a non-blank string kore_suborg claim. " +
                    "Check the client id and the assertion at lanes.agent-runtime.token-url.",
            )
            return null
        }
        return AgentRuntimeCaller(bearer = accessToken, callerId = azp, suborg = suborg)
    }

    private fun claimsOf(jwt: String): JsonNode? {
        val parts = jwt.split('.')
        if (parts.size != 3 || parts.any { it.isBlank() }) {
            log.warn(
                "The access_token is not a three-part JWT. Check the token URL lanes.agent-runtime.token-url and the client id.",
            )
            return null
        }
        val payload =
            try {
                Base64.getUrlDecoder().decode(parts[1])
            } catch (failure: IllegalArgumentException) {
                log.warn(
                    "The access_token JWT payload is not valid base64url (${failure.javaClass.simpleName}). " +
                        "Check the token URL lanes.agent-runtime.token-url and the token answer.",
                )
                return null
            }
        val claims = readObject(String(payload, StandardCharsets.UTF_8))
        if (claims == null) {
            log.warn(
                "The access_token JWT payload is not a JSON object. " +
                    "Check the token URL lanes.agent-runtime.token-url and the token answer.",
            )
            return null
        }
        return claims
    }

    private fun stringClaim(node: JsonNode, name: String): String? {
        val value = node.get(name) ?: return null
        if (!value.isString) return null
        return value.asString().ifBlank { null }
    }

    private fun readObject(body: String): JsonNode? {
        val node =
            try {
                MAPPER.readTree(body)
            } catch (failure: JacksonException) {
                return null
            }
        return if (node != null && node.isObject) node else null
    }

    private val log = LoggerFactory.getLogger(FederatedAgentRuntimeCallerSource::class.java)

    private companion object {
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
