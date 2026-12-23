package dev.kore.credentialprovider

import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.time.Duration
import java.util.Base64
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.TrustManagerFactory

class StoreFailure(message: String, fix: String) : PortFailure(message, fix, message)

data class OpenBaoSettings(
    val address: URI,
    val caFile: Path?,
    val authMount: String,
    val role: String,
    val tokenFile: Path,
    val kvMount: String,
    val pathPrefix: String,
    val timeout: Duration,
)

class OpenBaoSecretStore(
    private val settings: OpenBaoSettings,
    private val http: HttpClient = httpClientOf(settings),
    private val refusedTokenDirs: List<Path> = SERVICE_ACCOUNT_DIRS,
) : SecretStore {
    private val mapper = ObjectMapper()

    companion object {
        val SERVICE_ACCOUNT_DIRS: List<Path> = listOf(
            Path.of("/run/secrets/kubernetes.io/serviceaccount"),
            Path.of("/var/run/secrets/kubernetes.io/serviceaccount"),
        )
    }

    override fun read(suborg: String, grantName: String, deadline: Deadline): ByteArray? {
        require(NAME_FORM.matches(suborg) && NAME_FORM.matches(grantName)) {
            "the suborg \"$suborg\" and the grant name \"$grantName\" must each be one DNS label of at most 63 characters. Fix the URI before it reaches the store."
        }
        val end = deadline.capNanos(System.nanoTime() + settings.timeout.toNanos())
        val token = login(end)
        return readValue(suborg, grantName, token, end)
    }

    private fun login(deadline: Long): String {
        val body = mapper.createObjectNode().put("role", settings.role).put("jwt", jwtOf()).toString()
        val request = HttpRequest.newBuilder(settings.address.resolve("/v1/auth/${settings.authMount}/login"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body))
        val response = send(request, deadline)
        if (response.statusCode() != 200) {
            throw StoreFailure(
                "OpenBao answered status ${response.statusCode()} to the login",
                answerFix(response.statusCode(), "Check that the OpenBao role of the provider accepts its projected token, then retry the fetch."),
            )
        }
        val token = parse(response.body()).path("auth").path("client_token").asText()
        if (token.isEmpty()) {
            throw StoreFailure(
                "OpenBao answered the login with no client token",
                "Check the OpenBao role of the provider and its audience, then retry the fetch.",
            )
        }
        if (!token.all { it in ' '..'~' }) {
            throw StoreFailure(
                "OpenBao answered a client token that is not printable ASCII",
                "Check the OpenBao role of the provider and its audience, then retry the fetch.",
            )
        }
        return token
    }

    private fun jwtOf(): String {
        refuseServiceAccountToken()
        return try {
            Files.readString(settings.tokenFile).trim()
        } catch (unreadable: IOException) {
            throw StoreFailure(
                "the OpenBao token file cannot be read",
                "Set KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE to a file that holds the projected token, then retry the fetch.",
            )
        }
    }

    private fun refuseServiceAccountToken() {
        val given = settings.tokenFile.toAbsolutePath().normalize()
        val resolved = try {
            settings.tokenFile.toRealPath()
        } catch (missing: IOException) {
            given
        }
        if (refusedTokenDirs.any { given.startsWith(it) || resolved.startsWith(it) }) {
            throw StoreFailure(
                "the OpenBao token file is the ServiceAccount token of the pod, which also works against the Kubernetes API",
                "Mount a projected token with the audience openbao, and set KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE to its path, then retry the fetch.",
            )
        }
    }

    private fun readValue(suborg: String, grantName: String, token: String, deadline: Long): ByteArray? {
        val path = "/v1/${settings.kvMount}/data/${settings.pathPrefix}/$suborg/$grantName"
        val request = HttpRequest.newBuilder(settings.address.resolve(path))
            .header("X-Vault-Token", token)
            .GET()
        val response = send(request, deadline)
        return when (response.statusCode()) {
            200 -> valueOf(response.body())
            404 -> null
            else -> throw StoreFailure(
                "OpenBao answered status ${response.statusCode()} to the read",
                answerFix(response.statusCode(), "Check that the OpenBao policy of the provider reads its worker path, then retry the fetch."),
            )
        }
    }

    private fun valueOf(body: String): ByteArray? {
        val node = parse(body).path("data").path("data").path("value")
        if (node.isMissingNode || node.isNull) return null
        if (!node.isTextual) {
            throw StoreFailure(
                "OpenBao answered a value that is not a string",
                "Write the value again through the secrets API of the Secrets product.",
            )
        }
        val value = node.asText()
        if (value.isEmpty()) {
            throw StoreFailure(
                "the stored value is empty",
                "Write the value again through the secrets API of the Secrets product.",
            )
        }
        if (value.any { it.isISOControl() }) {
            throw StoreFailure(
                "the stored value has a control character",
                "Write the value again without it.",
            )
        }
        return value.toByteArray(StandardCharsets.UTF_8)
    }

    private fun parse(body: String): JsonNode =
        try {
            mapper.readTree(body)
        } catch (malformed: JsonProcessingException) {
            throw StoreFailure(
                "OpenBao answered a body that is not JSON",
                "Check that KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS names OpenBao, then retry the fetch.",
            )
        }

    private fun send(request: HttpRequest.Builder, deadline: Long): HttpResponse<String> {
        val remaining = Duration.ofNanos(deadline - System.nanoTime())
        if (remaining.isNegative || remaining.isZero) throw unanswered()
        val exchange = http.sendAsync(request.timeout(remaining).build(), HttpResponse.BodyHandlers.ofString())
        return try {
            exchange.get(remaining.toNanos(), TimeUnit.NANOSECONDS)
        } catch (stalled: TimeoutException) {
            exchange.cancel(true)
            throw unanswered()
        } catch (interrupted: InterruptedException) {
            exchange.cancel(true)
            Thread.currentThread().interrupt()
            throw StoreFailure("the request to OpenBao was interrupted", "Retry the fetch.")
        } catch (failed: ExecutionException) {
            val cause = failed.cause ?: failed
            if (cause is SSLException) {
                throw StoreFailure(
                    "the TLS connection to OpenBao failed its trust check",
                    "Set KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE to the PEM file of the CA that signed OpenBao, then start the provider again.",
                )
            }
            if (cause !is IOException) throw cause
            throw StoreFailure(
                "the request to OpenBao failed with ${cause::class.simpleName}",
                "Check that OpenBao is up at the address in KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS, then retry the fetch.",
            )
        }
    }

    private fun answerFix(status: Int, roleOrPolicyFix: String): String =
        if (status == 400 || status == 403) {
            roleOrPolicyFix
        } else {
            "Check that OpenBao is unsealed and healthy at the address in KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS, then retry the fetch."
        }

    private fun unanswered() = StoreFailure(
        "OpenBao did not answer within the time limit",
        "Check that OpenBao answers in time at the address in KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS, then retry the fetch.",
    )
}

private fun httpClientOf(settings: OpenBaoSettings): HttpClient {
    val builder = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(Duration.ofSeconds(2))
        .proxy(HttpClient.Builder.NO_PROXY)
    settings.caFile?.let { builder.sslContext(sslContextOf(it)) }
    return builder.build()
}

private fun sslContextOf(caFile: Path): SSLContext {
    val pem = try {
        Files.readString(caFile)
    } catch (unreadable: IOException) {
        throw caFailure("the OpenBao CA file cannot be read")
    }
    val certificates = try {
        pemBlocks(pem).filter { it.first == "CERTIFICATE" }.map { certificateOf(it.second) }
    } catch (malformed: IllegalArgumentException) {
        throw caFailure("the OpenBao CA file holds a block that is not base64")
    } catch (unparsable: GeneralSecurityException) {
        throw caFailure("the OpenBao CA file holds a certificate that cannot be read")
    }
    if (certificates.isEmpty()) throw caFailure("the OpenBao CA file holds no certificate")
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
    certificates.forEachIndexed { index, certificate -> store.setCertificateEntry("openbao-ca-$index", certificate) }
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
    return SSLContext.getInstance("TLS").apply { init(null, factory.trustManagers, null) }
}

private fun caFailure(reason: String) = StoreFailure(
    reason,
    "Set KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE to a readable PEM file of the OpenBao CA, then start the provider again.",
)

private val PEM_BLOCK = Regex("-----BEGIN ([A-Z ]+)-----([A-Za-z0-9+/=\\s]+?)-----END \\1-----")

internal fun pemBlocks(text: String): List<Pair<String, ByteArray>> =
    PEM_BLOCK.findAll(text).map { match ->
        match.groupValues[1] to Base64.getMimeDecoder().decode(match.groupValues[2])
    }.toList()

internal fun certificateOf(der: ByteArray): X509Certificate =
    CertificateFactory.getInstance("X.509").generateCertificate(der.inputStream()) as X509Certificate
