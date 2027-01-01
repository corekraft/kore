package dev.kore.credentialprovider

import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import org.bouncycastle.util.io.pem.PemObject
import org.bouncycastle.util.io.pem.PemWriter
import java.io.StringWriter
import java.math.BigInteger
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.time.Duration
import java.time.Instant
import java.util.Date

internal class TestPki(
    private val dir: Path,
    serverNames: List<String> = listOf("localhost", "127.0.0.1"),
    serverCertificateTime: (Instant) -> Pair<Instant, Instant> = { now ->
        now.minus(Duration.ofDays(1)) to now.plus(Duration.ofDays(1))
    },
) {
    private val caName = X500Name("CN=test-ca")
    private val caKeys = newKeys()
    val caCert: X509Certificate = certificate(caName, caKeys.public, caKeys.private, caName, null, ca = true)
    val caFile: Path = write("client-ca.pem", pem("CERTIFICATE", caCert.encoded))
    private val serverKeys = newKeys()
    val serverCert: X509Certificate

    init {
        val now = Instant.now()
        val (from, to) = serverCertificateTime(now)
        serverCert = certificate(
            X500Name("CN=${serverNames.first()}"),
            serverKeys.public,
            caKeys.private,
            caName,
            GeneralNames(
                serverNames.map { name ->
                    val kind = if (name.all { it.isDigit() || it == '.' || it == ':' }) {
                        GeneralName.iPAddress
                    } else {
                        GeneralName.dNSName
                    }
                    GeneralName(kind, name)
                }.toTypedArray(),
            ),
            ca = false,
            from = from,
            to = to,
        )
    }

    val bundle: Path = write(
        "tls-bundle.pem",
        pem("CERTIFICATE", serverCert.encoded) + pem("PRIVATE KEY", serverKeys.private.encoded),
    )

    fun clientCredentials(vararg uris: String): Pair<PrivateKey, Array<X509Certificate>> {
        val keys = newKeys()
        val names = GeneralNames(uris.map { GeneralName(GeneralName.uniformResourceIdentifier, it) }.toTypedArray())
        val cert = certificate(X500Name("CN=client"), keys.public, caKeys.private, caName, names, ca = false)
        return keys.private to arrayOf(cert)
    }

    private fun write(name: String, text: String): Path = Files.writeString(dir.resolve(name), text)

    private fun newKeys() = KeyPairGenerator.getInstance("EC").apply { initialize(256) }.generateKeyPair()

    private fun certificate(
        subject: X500Name,
        subjectKey: PublicKey,
        issuerKey: PrivateKey,
        issuer: X500Name,
        names: GeneralNames?,
        ca: Boolean,
        from: Instant = Instant.now().minus(Duration.ofDays(1)),
        to: Instant = Instant.now().plus(Duration.ofDays(1)),
    ): X509Certificate {
        val builder = JcaX509v3CertificateBuilder(
            issuer,
            BigInteger(63, SecureRandom()),
            Date.from(from),
            Date.from(to),
            subject,
            subjectKey,
        )
        names?.let { builder.addExtension(Extension.subjectAlternativeName, false, it) }
        if (ca) builder.addExtension(Extension.basicConstraints, true, BasicConstraints(true))
        val signer = JcaContentSignerBuilder("SHA256withECDSA").build(issuerKey)
        return JcaX509CertificateConverter().getCertificate(builder.build(signer))
    }

    private fun pem(type: String, der: ByteArray): String {
        val writer = StringWriter()
        PemWriter(writer).use { it.writeObject(PemObject(type, der)) }
        return writer.toString()
    }
}
