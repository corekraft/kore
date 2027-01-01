package dev.kore.credentialprovider

import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.locks.ReentrantLock

private const val ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
private const val GRANTS_AUDIENCE = "grants"
private const val MAX_TOKEN_ATTEMPTS = 2
private val TOKEN_FETCH_LIMIT: Duration = Duration.ofSeconds(2)
private val REFRESH_MARGIN: Duration = Duration.ofSeconds(30)

private data class CachedAccessToken(val value: String, val refreshAt: Instant)

internal class GrantsTokenExchange(
    private val tokenEndpoint: URI,
    private val clientId: String,
    private val serviceAccountTokenFile: Path,
    private val tokenCaFile: Path? = null,
    private val http: HttpClient = grantsHttpClient(tokenCaFile, GrantsCa.REALM),
    private val clock: Clock = Clock.systemUTC(),
    private val limit: Duration = TOKEN_FETCH_LIMIT,
) {
    private val mapper = ObjectMapper()
    private val lock = ReentrantLock()
    private val stateLock = Any()
    private var invalidations = 0L
    private var cached: CachedAccessToken? = null

    fun accessToken(deadline: Deadline): String {
        val waitNanos = deadline.remainingNanos()
        val acquired = try {
            if (waitNanos == Long.MAX_VALUE) {
                lock.lockInterruptibly()
                true
            } else {
                lock.tryLock(waitNanos, TimeUnit.NANOSECONDS)
            }
        } catch (interrupted: InterruptedException) {
            Thread.currentThread().interrupt()
            throw GrantsFailure("the token fetch was interrupted", "Retry the fetch.")
        }
        if (!acquired) {
            throw GrantsFailure(
                "the token fetch did not get the token lock within the time limit of the fetch",
                "Retry the fetch. The whole fetch has a time limit of 3.5 seconds.",
            )
        }
        try {
            val now = clock.instant()
            val kept = synchronized(stateLock) { cached }
            if (kept != null && now.isBefore(kept.refreshAt)) return kept.value
            val startedAt = synchronized(stateLock) { invalidations }
            val token = exchange(deadline)
            synchronized(stateLock) {
                if (invalidations != startedAt) {
                    throw GrantsFailure(
                        "the access token of the token endpoint was rejected while it was being fetched, so this provider discards it",
                        "Retry the fetch. The token fetched during a rejection is not used.",
                    )
                }
                cached = token
            }
            return token.value
        } finally {
            lock.unlock()
        }
    }

    fun invalidate() {
        synchronized(stateLock) {
            invalidations += 1
            cached = null
        }
    }

    private fun exchange(deadline: Deadline): CachedAccessToken {
        val overall = deadline.within(limit)
        var lastFailure: GrantsFailure? = null
        for (attempt in 1..MAX_TOKEN_ATTEMPTS) {
            val remaining = overall.remainingNanos()
            if (remaining <= 0) break
            val budget = if (attempt == 1) remaining / 2 else remaining
            if (budget <= 0) break
            try {
                val token = fetch(Duration.ofNanos(budget))
                return token
            } catch (failure: GrantsFailure) {
                lastFailure = failure
                if (!failure.retryable) break
            }
        }
        throw lastFailure ?: GrantsFailure(
            "the token endpoint of the realm did not answer within ${limit.toMillis()} ms",
            "Check that the token endpoint answers at the address in ${GrantsSettings.TOKEN_ENDPOINT}, then retry the fetch.",
        )
    }

    private fun fetch(budget: Duration): CachedAccessToken {
        val projected = projectedToken()
        val body = formBodyOf(projected)
        val request = try {
            HttpRequest.newBuilder(tokenEndpoint)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .timeout(budget)
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        } catch (invalid: IllegalArgumentException) {
            throw GrantsFailure(
                "the token request of the realm could not be built",
                "Check that ${GrantsSettings.TOKEN_ENDPOINT} names the https token endpoint of the realm, then retry the fetch.",
            )
        }
        val response = send(request, budget)
        if (response.statusCode() != 200) throw refusalForStatus(response.statusCode())
        return parseToken(response.body())
    }

    private fun projectedToken(): String {
        val raw = try {
            Files.readString(serviceAccountTokenFile)
        } catch (unreadable: IOException) {
            throw unreadableTokenFile()
        } catch (denied: SecurityException) {
            throw unreadableTokenFile()
        }
        val token = raw.trim()
        if (token.isEmpty()) {
            throw GrantsFailure(
                "the projected ServiceAccount token file holds no token",
                "Check the projection of the ServiceAccount token and set ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} to its file, then retry the fetch.",
            )
        }
        if (!token.all { it in '!'..'~' }) {
            throw GrantsFailure(
                "the projected ServiceAccount token file holds an invalid token",
                "Check the projection of the ServiceAccount token and set ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} to its file, then retry the fetch.",
            )
        }
        return token
    }

    private fun unreadableTokenFile(): GrantsFailure = GrantsFailure(
        "the projected ServiceAccount token file cannot be read",
        "Set ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} to a readable file that holds the projected ServiceAccount token, then retry the fetch.",
    )

    private fun formBodyOf(projected: String): String =
        listOf(
            "grant_type" to "client_credentials",
            "client_id" to clientId,
            "client_assertion_type" to ASSERTION_TYPE,
            "client_assertion" to projected,
        ).joinToString("&") { (name, value) -> "${encode(name)}=${encode(value)}" }

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)

    private fun send(request: HttpRequest, budget: Duration): HttpResponse<String> {
        val exchange = http.sendAsync(request, HttpResponse.BodyHandlers.ofString())
        try {
            return exchange.get(budget.toNanos(), TimeUnit.NANOSECONDS)
        } catch (stalled: TimeoutException) {
            exchange.cancel(true)
            throw GrantsFailure(
                "the token endpoint did not finish answering within ${budget.toMillis()} ms",
                "Check that the token endpoint answers in time at the address in ${GrantsSettings.TOKEN_ENDPOINT}, then retry the fetch.",
                retryable = true,
            )
        } catch (failed: ExecutionException) {
            val cause = failed.cause ?: failed
            if (isTlsFailure(cause)) throw tlsFailure(cause)
            if (cause is HttpTimeoutException) {
                throw GrantsFailure(
                    "the token endpoint did not finish answering within ${budget.toMillis()} ms",
                    "Check that the token endpoint answers in time at the address in ${GrantsSettings.TOKEN_ENDPOINT}, then retry the fetch.",
                    retryable = true,
                )
            }
            if (cause !is IOException) throw cause
            throw GrantsFailure(
                "the token endpoint could not be reached",
                "Check that the token endpoint answers at the address in ${GrantsSettings.TOKEN_ENDPOINT}, then retry the fetch.",
                retryable = true,
            )
        } catch (interrupted: InterruptedException) {
            exchange.cancel(true)
            Thread.currentThread().interrupt()
            throw GrantsFailure("the token request was interrupted", "Retry the fetch.")
        }
    }

    private fun refusalForStatus(status: Int): GrantsFailure =
        if (status == 400) {
            GrantsFailure(
                "the token endpoint refused the client assertion or request with status 400",
                "Check that ${GrantsSettings.CLIENT_ID} names the client of the realm and that ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} holds its projected ServiceAccount token, then retry the fetch.",
            )
        } else if (status == 401 || status == 403) {
            GrantsFailure(
                "the token endpoint refused the client with status $status",
                "Check that ${GrantsSettings.CLIENT_ID} names the client of the realm and that ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} holds its projected ServiceAccount token, then retry the fetch.",
            )
        } else {
            GrantsFailure(
                "the token endpoint answered status $status",
                "Check that ${GrantsSettings.TOKEN_ENDPOINT} names the token endpoint of the realm, then retry the fetch.",
                retryable = status in 500..599,
            )
        }

    private fun parseToken(body: String): CachedAccessToken {
        val answer = readObject(body) ?: throw invalidAnswer("the answer is not a JSON object")
        val access = answer.get("access_token")
        if (access == null || !access.isTextual || access.asText().isBlank()) {
            throw invalidAnswer("the answer has no access token")
        }
        val token = access.asText()
        if (!token.all { it in '!'..'~' }) {
            throw invalidAnswer("the access token is not a valid header value")
        }
        val claims = claimsOf(token)
        if (!namesGrants(claims)) {
            throw GrantsFailure(
                "the access token of the token endpoint does not name the audience grants",
                "Check that the client named by ${GrantsSettings.CLIENT_ID} has an access token with the audience grants, then retry the fetch.",
            )
        }
        val now = clock.instant()
        val expiresAt = expiresAtOf(claims, answer, now) ?: throw invalidAnswer("the access token names no end time")
        if (!expiresAt.isAfter(now)) {
            throw GrantsFailure(
                "the access token of the token endpoint has already ended",
                "Check that the clock of the provider and the token endpoint agree, then retry the fetch.",
            )
        }
        return CachedAccessToken(token, expiresAt.minus(REFRESH_MARGIN))
    }

    private fun claimsOf(jwt: String): JsonNode {
        val parts = jwt.split('.')
        if (parts.size != 3 || parts.any { it.isBlank() }) {
            throw invalidAnswer("the access token is not a three-part JSON web token")
        }
        val payload = try {
            Base64.getUrlDecoder().decode(parts[1])
        } catch (malformed: IllegalArgumentException) {
            throw invalidAnswer("the access token payload is not base64url")
        }
        return readObject(String(payload, StandardCharsets.UTF_8))
            ?: throw invalidAnswer("the access token payload is not a JSON object")
    }

    private fun namesGrants(claims: JsonNode): Boolean {
        val audience = claims.get("aud") ?: return false
        return when {
            audience.isTextual -> audience.asText() == GRANTS_AUDIENCE
            audience.isArray -> audience.any { it.isTextual && it.asText() == GRANTS_AUDIENCE }
            else -> false
        }
    }

    private fun expiresAtOf(claims: JsonNode, answer: JsonNode, now: Instant): Instant? {
        val exp = claims.get("exp")
        if (exp != null && exp.isNumber) return Instant.ofEpochSecond(exp.asLong())
        val expiresIn = answer.get("expires_in")
        if (expiresIn != null && expiresIn.isNumber && expiresIn.asLong() > 0) {
            return now.plusSeconds(expiresIn.asLong())
        }
        return null
    }

    private fun readObject(text: String): JsonNode? =
        try {
            val node = mapper.readTree(text)
            if (node != null && node.isObject) node else null
        } catch (malformed: JsonProcessingException) {
            null
        }

    private fun invalidAnswer(reason: String): GrantsFailure = GrantsFailure(
        "the token endpoint answered a token that this provider cannot use: $reason",
        "Check that ${GrantsSettings.TOKEN_ENDPOINT} is the token endpoint of the realm and that ${GrantsSettings.CLIENT_ID} is the client, then retry the fetch.",
    )

    private fun tlsFailure(cause: Throwable): GrantsFailure =
        GrantsFailure(
            "The TLS connection to the token endpoint was refused: ${cause.javaClass.simpleName}.",
            GrantsCa.REALM.tlsFix(tokenCaFile),
        )
}
