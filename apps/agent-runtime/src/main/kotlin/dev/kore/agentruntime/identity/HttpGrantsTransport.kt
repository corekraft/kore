package dev.kore.agentruntime.identity

import java.io.File
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.time.Duration
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class HttpGrantsTransport(
    private val baseUrl: String,
    private val client: HttpClient,
) : GrantsTransport {
    init {
        check(baseUrl.startsWith("https://")) {
            "agent-runtime.grants.base-url is $baseUrl. Set it to an https address of Grants, because each call carries a token."
        }
    }

    override fun send(method: String, path: String, token: String, body: String?): GrantsReply {
        val publisher = body?.let { HttpRequest.BodyPublishers.ofString(it) } ?: HttpRequest.BodyPublishers.noBody()
        val request = HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + path))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
            .timeout(TIMEOUT)
            .method(method, publisher)
            .build()
        val response =
            try {
                sendWithin(client, request, TIMEOUT)
            } catch (interrupted: InterruptedException) {
                Thread.currentThread().interrupt()
                throw IOException("The call to Grants was interrupted.", interrupted)
            }
        return GrantsReply(response.statusCode(), response.body())
    }

    private companion object {
        val TIMEOUT: Duration = Duration.ofSeconds(10)
    }
}

internal fun sendWithin(client: HttpClient, request: HttpRequest, limit: Duration): HttpResponse<String> {
    val pending = client.sendAsync(request, HttpResponse.BodyHandlers.ofString())
    return try {
        pending.get(limit.toMillis(), TimeUnit.MILLISECONDS)
    } catch (late: TimeoutException) {
        pending.cancel(true)
        throw IOException("Grants did not send the whole answer within ${limit.toSeconds()} seconds.", late)
    } catch (failed: ExecutionException) {
        throw IOException("The call to Grants failed before its answer was read.", failed.cause)
    }
}

internal fun grantsTrustManager(
    caFile: String,
    settingName: String = "agent-runtime.grants.ca-file",
): X509TrustManager {
    val authority = if (settingName == "agent-runtime.grants.realm-ca-file") "the realm" else "Grants"
    check(caFile.isNotBlank()) {
        "$settingName is not set. Set it to the PEM file of the certificate authority of $authority."
    }
    val certificates = runCatching {
        File(caFile).inputStream().use { stream ->
            CertificateFactory.getInstance("X.509").generateCertificates(stream).toList()
        }
    }.getOrElse { caFileUnreadable(settingName, caFile) }
    if (certificates.isEmpty()) caFileUnreadable(settingName, caFile)
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
        load(null, null)
        certificates.forEachIndexed { index, certificate ->
            setCertificateEntry("grants-ca-$index", certificate)
        }
    }
    val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
    return trust.trustManagers.filterIsInstance<X509TrustManager>().first()
}

fun grantsHttpClient(
    caFile: String,
    settingName: String = "agent-runtime.grants.ca-file",
): HttpClient {
    val trustManager = grantsTrustManager(caFile, settingName)
    val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trustManager), null) }
    return HttpClient.newBuilder()
        .sslContext(tls)
        .connectTimeout(CONNECT_TIMEOUT)
        .followRedirects(HttpClient.Redirect.NEVER)
        .build()
}

private fun caFileUnreadable(settingName: String, caFile: String): Nothing =
    error("$settingName names $caFile, which cannot be read as a PEM certificate. Mount the PEM file there.")

private val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(5)
