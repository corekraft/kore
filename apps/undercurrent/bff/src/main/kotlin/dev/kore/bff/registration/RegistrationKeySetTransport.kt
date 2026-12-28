package dev.kore.bff.registration

import java.io.IOException
import java.net.http.HttpClient
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory

internal fun keySetClient(caFile: Path?): HttpClient =
    if (caFile == null) {
        KEY_SET_CLIENT
    } else {
        HttpClient.newBuilder().sslContext(clusterCaContext(caFile)).build()
    }

private fun clusterCaContext(caFile: Path): SSLContext =
    SSLContext.getInstance("TLS").apply { init(null, clusterCaTrust(caFile), null) }

internal fun clusterCaTrust(caFile: Path): Array<TrustManager> {
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
    readCertificates(caFile).forEachIndexed { index, certificate ->
        store.setCertificateEntry("cluster-ca-$index", certificate)
    }
    return TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        .apply { init(store) }
        .trustManagers
}

private fun readCertificates(caFile: Path): List<X509Certificate> {
    val read =
        try {
            Files.newInputStream(caFile).use {
                CertificateFactory.getInstance("X.509").generateCertificates(it)
            }
        } catch (unreadable: IOException) {
            throw IllegalStateException(
                "The CA file $caFile cannot be read: ${unreadable.javaClass.simpleName}. " +
                    "Set UNDERCURRENT_REGISTRATION_CA_FILE to the PEM file of the cluster CA, or unset it.",
                unreadable,
            )
        } catch (malformed: CertificateException) {
            throw IllegalStateException(noCertificateMessage(caFile), malformed)
        }
    val certificates = read.filterIsInstance<X509Certificate>()
    check(certificates.isNotEmpty()) { noCertificateMessage(caFile) }
    return certificates
}

private fun noCertificateMessage(caFile: Path): String =
    "The CA file $caFile holds no certificate. " +
        "Set UNDERCURRENT_REGISTRATION_CA_FILE to a PEM file that holds the cluster CA certificate."

internal fun bearerFrom(tokenFile: Path?): () -> String? = { tokenFile?.let { readToken(it) } }

private fun readToken(tokenFile: Path): String {
    val content =
        try {
            Files.readString(tokenFile)
        } catch (unreadable: IOException) {
            throw IllegalStateException(
                "The token file $tokenFile cannot be read: ${unreadable.javaClass.simpleName}. " +
                    "Set UNDERCURRENT_REGISTRATION_TOKEN_FILE to a readable file, or unset it.",
                unreadable,
            )
        }
    val token = content.removeSuffix("\r\n").removeSuffix("\n")
    check(token.isNotEmpty()) {
        "The token file $tokenFile is empty. " +
            "Set UNDERCURRENT_REGISTRATION_TOKEN_FILE to the file that the projected token is mounted at."
    }
    check(token.all { it in visibleAscii }) {
        "The token file $tokenFile holds a character that is not visible ASCII, or more than one line. " +
            "Set UNDERCURRENT_REGISTRATION_TOKEN_FILE to a file that holds only the token, " +
            "with at most one line break at its end."
    }
    return token
}

private val visibleAscii = '!'..'~'
