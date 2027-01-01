package dev.kore.agentruntime.identity

import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.math.BigInteger
import java.nio.charset.StandardCharsets
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import tools.jackson.databind.json.JsonMapper

const val CLIENT_ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"

data class RealmReply(val status: Int, val body: String)

class ServiceAccountGrantsSignIn(
    private val realmTokenUrl: String,
    private val clientId: String,
    private val tokenFile: String,
    private val scope: String?,
    private val client: HttpClient,
    private val clock: Clock,
    private val readTokenFile: (String) -> String = READ_TOKEN_FILE,
    private val callRealm: (String) -> RealmReply = { form -> postForm(client, realmTokenUrl, form) },
) : GrantsSignIn {
    private val lock = ReentrantLock()
    private var cached: CachedToken? = null

    override fun token(): String =
        lock.withLock {
            val now = clock.instant()
            val current = cached
            if (current != null && Duration.between(now, current.expiresAt) >= RENEW_BEFORE) {
                current.token
            } else {
                exchange(now).also { cached = it }.token
            }
        }

    private fun exchange(now: Instant): CachedToken {
        val assertion =
            readProjectedToken(tokenFile, readTokenFile)
                ?: throw WorkerIdentityUnavailable(
                    "The token file of agent-runtime.grants.token-file could not be read, or it holds no token. " +
                        "Check that the chart mounts the projected service account token there. Nothing started. Send the start again.",
                )
        val reply = realm(formOf(assertion))
        if (reply.status != 200) {
            throw WorkerIdentityUnavailable(
                "The realm refused the token exchange with status ${reply.status}. " +
                    "Check agent-runtime.grants.realm-token-url and agent-runtime.grants.client-id. Nothing started. Send the start again.",
            )
        }
        val node = runCatching { JSON.readTree(reply.body) }.getOrNull()
        val token =
            node?.path("access_token")?.takeIf { it.isString }?.asString()
                ?.takeIf { value -> value.isNotEmpty() && value.all { it in '!'..'~' } }
        val lifetime =
            node?.path("expires_in")?.takeIf { it.isIntegralNumber }
                ?.let { it.toString().toBigIntegerOrNull() }
                ?.takeIf { it > BigInteger.ZERO }
                ?.min(BigInteger.valueOf(MAX_LIFETIME_SECONDS))
                ?.toLong()
                ?: 0L
        if (token == null || lifetime <= 0L) {
            throw WorkerIdentityUnavailable(
                "The realm answered the token exchange without an access token and its life. " +
                    "Check agent-runtime.grants.realm-token-url. Nothing started. Send the start again.",
            )
        }
        return CachedToken(token, now.plusSeconds(lifetime))
    }

    private fun realm(form: String): RealmReply =
        try {
            callRealm(form)
        } catch (failed: IOException) {
            throw WorkerIdentityUnavailable(
                "The realm did not answer the token exchange. Check that agent-runtime.grants.realm-token-url is reachable " +
                    "from the service. Nothing started. Send the start again.",
                failed,
            )
        } catch (interrupted: InterruptedException) {
            Thread.currentThread().interrupt()
            throw WorkerIdentityUnavailable(
                "The token exchange with the realm was interrupted. Nothing started. Send the start again.",
                interrupted,
            )
        } catch (failed: IllegalArgumentException) {
            throw WorkerIdentityUnavailable(
                "agent-runtime.grants.realm-token-url is not a web address. Set it to the token endpoint of the realm.",
                failed,
            )
        }

    private fun formOf(assertion: String): String {
        val fields = linkedMapOf(
            "grant_type" to "client_credentials",
            "client_id" to clientId,
            "client_assertion_type" to CLIENT_ASSERTION_TYPE,
            "client_assertion" to assertion,
        )
        scope?.takeIf { it.isNotBlank() }?.let { fields["scope"] = it }
        return fields.entries.joinToString("&") { (name, value) -> encoded(name) + "=" + encoded(value) }
    }

    private class CachedToken(val token: String, val expiresAt: Instant)

    private companion object {
        val RENEW_BEFORE: Duration = Duration.ofSeconds(30)
        const val MAX_LIFETIME_SECONDS: Long = 3600L
        val JSON: JsonMapper = JsonMapper.builder().build()

        fun encoded(text: String): String = URLEncoder.encode(text, StandardCharsets.UTF_8)

        fun postForm(client: HttpClient, realmTokenUrl: String, form: String): RealmReply {
            val request = HttpRequest.newBuilder(URI.create(realmTokenUrl))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .header("Accept", "application/json")
                .timeout(REQUEST_TIMEOUT)
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build()
            val response = client.send(request, HttpResponse.BodyHandlers.ofString())
            return RealmReply(response.statusCode(), response.body())
        }

        val REQUEST_TIMEOUT: Duration = Duration.ofSeconds(10)
    }
}
