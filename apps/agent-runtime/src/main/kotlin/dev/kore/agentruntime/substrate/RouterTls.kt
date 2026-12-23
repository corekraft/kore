package dev.kore.agentruntime.substrate

import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyStore
import java.security.cert.Certificate
import java.security.cert.CertificateFactory
import java.security.spec.InvalidKeySpecException
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory

private const val CONNECT_MILLIS = 10_000
private const val MAX_PORT = 65535
private const val PRIVATE_KEY = "PRIVATE KEY"

class RouterTls(private val router: String, private val credentials: String, private val authority: String) {
    fun open(): Socket {
        val host = router.substringBeforeLast(':', "")
        val port = router.substringAfterLast(':').toIntOrNull()
        if (host.isBlank() || port == null || port !in 1..MAX_PORT) {
            throw IOException("'$router' is no address. Set agent-runtime.substrate.router to host:port.")
        }
        val tls = try {
            context()
        } catch (failure: GeneralSecurityException) {
            throw unusable(failure)
        } catch (failure: IllegalArgumentException) {
            throw unusable(failure)
        } catch (failure: NoSuchElementException) {
            throw unusable(failure)
        }
        val plain = Socket()
        return try {
            plain.connect(InetSocketAddress(host, port), CONNECT_MILLIS)
            val socket = tls.socketFactory.createSocket(plain, host, port, true) as SSLSocket
            socket.sslParameters = socket.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
            socket.soTimeout = CONNECT_MILLIS
            socket.startHandshake()
            socket
        } catch (failure: IOException) {
            plain.close()
            throw IOException(
                "No TLS connection to $router: ${failure.message}. Check that agent-runtime.substrate.router " +
                    "names atenet-router and that agent-runtime.substrate.router-ca holds its authority.",
                failure,
            )
        }
    }

    private fun unusable(failure: Exception) = IOException(
        "agent-runtime.substrate.router-credentials or router-ca holds no usable key or certificate: " +
            "${failure.message}. Set each to the PEM file of the mounted volume.",
        failure,
    )

    private fun context(): SSLContext {
        val bundle = read(credentials, "agent-runtime.substrate.router-credentials")
        val key = blocks(bundle, PRIVATE_KEY).firstOrNull()
            ?: throw IOException(
                "$credentials holds no PKCS8 private key. Set agent-runtime.substrate.router-credentials " +
                    "to a PEM file with the key and its certificate chain.",
            )
        val chain = certificates(bundle).toTypedArray<Certificate>()
        val identity = KeyStore.getInstance("PKCS12").apply { load(null) }
        identity.setKeyEntry("agent-runtime", privateKey(key), CharArray(0), chain)
        val keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        keys.init(identity, CharArray(0))
        val roots = KeyStore.getInstance("PKCS12").apply { load(null) }
        val trusted = certificates(read(authority, "agent-runtime.substrate.router-ca"))
        if (trusted.isEmpty()) {
            throw IOException(
                "agent-runtime.substrate.router-ca holds no certificate. Set it to the PEM file of the mounted volume.",
            )
        }
        trusted
            .forEachIndexed { index, root -> roots.setCertificateEntry("root-$index", root) }
        val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        trust.init(roots)
        return SSLContext.getInstance("TLS").apply { init(keys.keyManagers, trust.trustManagers, null) }
    }

    private fun read(path: String, setting: String): String {
        val file = File(path)
        if (path.isBlank() || !file.isFile || !file.canRead()) {
            throw IOException("$setting names no readable file: set it to the PEM file of the mounted volume")
        }
        return file.readText()
    }

    private fun blocks(pem: String, label: String): List<ByteArray> =
        Regex("-----BEGIN $label-----([^-]+)-----END $label-----").findAll(pem)
            .map { Base64.getMimeDecoder().decode(it.groupValues[1].trim()) }
            .toList()

    private fun certificates(pem: String) =
        blocks(pem, "CERTIFICATE").map { CertificateFactory.getInstance("X.509").generateCertificate(it.inputStream()) }

    private fun privateKey(encoded: ByteArray) =
        listOf("EC", "RSA", "Ed25519").firstNotNullOf { algorithm ->
            try {
                KeyFactory.getInstance(algorithm).generatePrivate(PKCS8EncodedKeySpec(encoded))
            } catch (_: InvalidKeySpecException) {
                null
            }
        }
}
