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

fun grantsHttpClient(caFile: String): HttpClient {
    check(caFile.isNotBlank()) {
        "agent-runtime.grants.ca-file is not set. Set it to the PEM file of the certificate authority of Grants."
    }
    val certificate = runCatching {
        File(caFile).inputStream().use { CertificateFactory.getInstance("X.509").generateCertificate(it) }
    }.getOrElse {
        error("agent-runtime.grants.ca-file names $caFile, which cannot be read as a PEM certificate. Mount the PEM file there.")
    }
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
        load(null, null)
        setCertificateEntry("grants-ca", certificate)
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
