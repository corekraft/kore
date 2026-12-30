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
        if (tokenFile.isBlank() || tokenUrl.isBlank() || clientId.isBlank()) return null
        val projectedToken = readToken() ?: return null
        val request =
            try {
                HttpRequest.newBuilder(URI.create(tokenUrl))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(requestTimeout)
                    .POST(HttpRequest.BodyPublishers.ofString(formBody(projectedToken)))
                    .build()
            } catch (failure: IllegalArgumentException) {
                return null
            }
        val response =
            try {
                client.send(request, HttpResponse.BodyHandlers.ofString())
            } catch (failure: IOException) {
                return null
            } catch (failure: InterruptedException) {
                Thread.currentThread().interrupt()
                return null
            }
        if (response.statusCode() != 200) return null
        return callerOf(response.body())
    }

    private fun readToken(): String? =
        try {
            readTokenFile(tokenFile).trim().ifBlank { null }?.takeIf { token -> token.all { it in '!'..'~' } }
        } catch (failure: IOException) {
            null
        } catch (failure: InvalidPathException) {
            null
        } catch (failure: SecurityException) {
            null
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
        val node = readObject(body) ?: return null
        val accessToken = stringClaim(node, "access_token") ?: return null
        val claims = claimsOf(accessToken) ?: return null
        val azp = stringClaim(claims, "azp") ?: return null
        val suborg = stringClaim(claims, "kore_suborg") ?: return null
        return AgentRuntimeCaller(bearer = accessToken, callerId = azp, suborg = suborg)
    }

    private fun claimsOf(jwt: String): JsonNode? {
        val parts = jwt.split('.')
        if (parts.size != 3 || parts.any { it.isBlank() }) return null
        val payload =
            try {
                Base64.getUrlDecoder().decode(parts[1])
            } catch (failure: IllegalArgumentException) {
                return null
            }
        return readObject(String(payload, StandardCharsets.UTF_8))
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

    private companion object {
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
