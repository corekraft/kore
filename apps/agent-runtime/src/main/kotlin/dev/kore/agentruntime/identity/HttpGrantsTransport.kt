package dev.kore.agentruntime.identity

import java.io.File
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.time.Duration
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory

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
                client.send(request, HttpResponse.BodyHandlers.ofString())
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

fun readCertificates(file: String, setting: String): List<X509Certificate> {
    check(file.isNotBlank()) {
        "$setting is not set. Set it to the PEM file of the certificate authority that signs the server."
    }
    val certificates = runCatching {
        File(file).inputStream().use { CertificateFactory.getInstance("X.509").generateCertificates(it) }
    }.getOrElse {
        error("$setting names $file, which cannot be read as PEM certificates. Mount the PEM file there.")
    }.filterIsInstance<X509Certificate>()
    check(certificates.isNotEmpty()) {
        "$setting names $file, which holds no PEM certificate. Put the PEM file of the certificate authority in it."
    }
    return certificates
}

fun grantsHttpClient(caFile: String, setting: String): HttpClient {
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
        load(null, null)
        readCertificates(caFile, setting).forEachIndexed { index, certificate ->
            setCertificateEntry("$setting-${index + 1}", certificate)
        }
    }
    val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
    val tls = SSLContext.getInstance("TLS").apply { init(null, trust.trustManagers, null) }
    return HttpClient.newBuilder()
        .sslContext(tls)
        .connectTimeout(CONNECT_TIMEOUT)
        .followRedirects(HttpClient.Redirect.NEVER)
        .build()
}

private val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(5)
