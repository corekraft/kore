package dev.kore.credentialprovider

import io.grpc.netty.GrpcSslContexts
import io.netty.buffer.ByteBufAllocator
import io.netty.handler.ssl.ApplicationProtocolNegotiator
import io.netty.handler.ssl.ClientAuth
import io.netty.handler.ssl.SslContext
import io.netty.handler.ssl.SslContextBuilder
import io.netty.handler.ssl.SslProvider
import java.net.InetAddress
import java.net.Socket
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.Principal
import java.security.PrivateKey
import java.security.Security
import java.security.Signature
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.security.spec.InvalidKeySpecException
import java.security.spec.PKCS8EncodedKeySpec
import javax.net.ssl.KeyManager
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.KeyManagerFactorySpi
import javax.net.ssl.ManagerFactoryParameters
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSessionContext
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.TrustManagerFactorySpi
import javax.net.ssl.X509ExtendedKeyManager
import javax.net.ssl.X509ExtendedTrustManager

private const val SERVER_ALIAS = "credential-provider"

internal fun serverSslContext(bundle: Path, clientCa: Path, writeLine: (String) -> Unit): SslContext {
    val keys = keyManagerFactory(BundleKeyManager(bundle, writeLine))
    val trust = trustManagerFactory(ClientCaTrustManager(clientCa, writeLine))
    return FreshSslContext {
        GrpcSslContexts.configure(
            SslContextBuilder.forServer(keys)
                .trustManager(trust)
                .clientAuth(ClientAuth.REQUIRE)
                .protocols("TLSv1.3"),
            SslProvider.JDK,
        ).build()
    }
}

internal class FreshSslContext(private val build: () -> SslContext) : SslContext() {
    private val template: SslContext = build()

    override fun isClient(): Boolean = template.isClient()

    override fun cipherSuites(): List<String> = template.cipherSuites()

    override fun applicationProtocolNegotiator(): ApplicationProtocolNegotiator =
        template.applicationProtocolNegotiator()

    override fun sessionContext(): SSLSessionContext = template.sessionContext()

    override fun newEngine(alloc: ByteBufAllocator): SSLEngine = build().newEngine(alloc)

    override fun newEngine(alloc: ByteBufAllocator, peerHost: String, peerPort: Int): SSLEngine =
        build().newEngine(alloc, peerHost, peerPort)
}

internal class CurrentFile<T>(
    private val path: Path,
    private val variable: String,
    private val whatItHolds: String,
    private val writeLine: (String) -> Unit,
    private val load: (String) -> T,
) {
    private var loaded: Pair<String, T>? = null

    @Synchronized
    fun get(): T {
        try {
            val text = Files.readString(path)
            loaded?.let { if (it.first == text) return it.second }
            val value = load(text)
            loaded = text to value
            return value
        } catch (failure: Exception) {
            writeLine(
                "$variable names \"${escaped(path.toString())}\", which cannot be used for a new connection: ${escaped(failure.message.toString())}. " +
                    "Set $variable to $whatItHolds.",
            )
            throw failure
        }
    }
}

internal class BundleKeyManager(bundle: Path, writeLine: (String) -> Unit) : X509ExtendedKeyManager() {
    private val current = CurrentFile(
        bundle,
        ProviderSettings.TLS_BUNDLE,
        "a PEM file that holds the server certificate and its key",
        writeLine,
        ::identityOf,
    )

    override fun getClientAliases(keyType: String?, issuers: Array<Principal>?): Array<String>? = null

    override fun chooseClientAlias(keyTypes: Array<String>?, issuers: Array<Principal>?, socket: Socket?): String? = null

    override fun getServerAliases(keyType: String?, issuers: Array<Principal>?): Array<String> = arrayOf(SERVER_ALIAS)

    override fun chooseServerAlias(keyType: String?, issuers: Array<Principal>?, socket: Socket?): String = SERVER_ALIAS

    override fun chooseEngineClientAlias(keyType: Array<String>?, issuers: Array<Principal>?, engine: SSLEngine?): String? = null

    override fun chooseEngineServerAlias(keyType: String?, issuers: Array<Principal>?, engine: SSLEngine?): String = SERVER_ALIAS

    override fun getCertificateChain(alias: String?): Array<X509Certificate> = current.get().chain

    override fun getPrivateKey(alias: String?): PrivateKey = current.get().key
}

private inline fun refusedWith(writeLine: (String) -> Unit, check: () -> Unit) {
    try {
        check()
    } catch (refusal: CertificateException) {
        writeLine(
            "A client certificate was refused by the client CA: ${refusal.javaClass.simpleName}. " +
                "Check that the client certificate is signed by the CA in ${ProviderSettings.CLIENT_CA} and has not expired.",
        )
        throw refusal
    }
}

internal class ClientCaTrustManager(caFile: Path, private val writeLine: (String) -> Unit) : X509ExtendedTrustManager() {
    private val current = CurrentFile(
        caFile,
        ProviderSettings.CLIENT_CA,
        "a PEM file of the CA that signs client certificates",
        writeLine,
        { trustManagerOf("client CA", it) },
    )

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?, socket: Socket?) {
        val manager = current.get()
        refusedWith(writeLine) { manager.checkClientTrusted(chain, authType, socket) }
    }

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?, engine: SSLEngine?) {
        val manager = current.get()
        refusedWith(writeLine) { manager.checkClientTrusted(chain, authType, engine) }
    }

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) {
        val manager = current.get()
        refusedWith(writeLine) { manager.checkClientTrusted(chain, authType) }
    }

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?, socket: Socket?) =
        current.get().checkServerTrusted(chain, authType, socket)

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?, engine: SSLEngine?) =
        current.get().checkServerTrusted(chain, authType, engine)

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) =
        current.get().checkServerTrusted(chain, authType)

    override fun getAcceptedIssuers(): Array<X509Certificate> = current.get().acceptedIssuers
}

internal class GrantsCaTrustManager(caFile: Path, private val host: String) : X509ExtendedTrustManager() {
    private val current = CurrentFile(
        caFile,
        GrantsSettings.CA_FILE,
        "a PEM file of the CA that signs the certificate of Grants",
        {},
        { trustManagerOf("Grants CA", it) },
    )

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?, socket: Socket?) =
        current.get().checkClientTrusted(chain, authType, socket)

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?, engine: SSLEngine?) =
        current.get().checkClientTrusted(chain, authType, engine)

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) =
        current.get().checkClientTrusted(chain, authType)

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?, socket: Socket?) {
        current.get().checkServerTrusted(chain, authType, socket)
        requireNamedHost(chain)
    }

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?, engine: SSLEngine?) {
        current.get().checkServerTrusted(chain, authType, engine)
        requireNamedHost(chain)
    }

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
        current.get().checkServerTrusted(chain, authType)
        requireNamedHost(chain)
    }

    override fun getAcceptedIssuers(): Array<X509Certificate> = current.get().acceptedIssuers

    private fun requireNamedHost(chain: Array<X509Certificate>?) {
        val leaf = chain?.firstOrNull() ?: throw CertificateException("the certificate chain is empty")
        val names = leaf.subjectAlternativeNames.orEmpty()
        val ipLiteral = host.contains(':') || host.all { it.isDigit() || it == '.' }
        val matches = names.any { entry ->
            val kind = entry[0] as? Int
            val value = entry[1] as? String
            when {
                kind == null || value == null -> false
                ipLiteral -> kind == 7 && sameAddress(host, value)
                else -> kind == 2 && matchesDnsName(host, value)
            }
        }
        if (!matches) throw CertificateException("the certificate does not name the host $host")
    }

    private fun sameAddress(host: String, name: String): Boolean =
        try {
            InetAddress.getByName(host) == InetAddress.getByName(name)
        } catch (malformed: Exception) {
            host.equals(name, ignoreCase = true)
        }

    private fun matchesDnsName(host: String, name: String): Boolean {
        val expected = host.lowercase().trimEnd('.')
        val pattern = name.lowercase().trimEnd('.')
        if (!pattern.startsWith("*.")) return expected == pattern
        val suffix = pattern.removePrefix("*.")
        val dot = expected.indexOf('.')
        return dot > 0 && expected.substring(dot + 1) == suffix
    }
}

private class Identity(val chain: Array<X509Certificate>, val key: PrivateKey)

private fun identityOf(text: String): Identity {
    val blocks = pemBlocks(text)
    val chain = blocks.filter { it.first == "CERTIFICATE" }.map { certificateOf(it.second) }
    check(chain.isNotEmpty()) {
        "the TLS bundle has no CERTIFICATE block. Write the server certificate into the bundle file in PEM form."
    }
    val keyBlock = blocks.firstOrNull { it.first == "PRIVATE KEY" }
        ?: throw IllegalStateException("the TLS bundle has no PRIVATE KEY block. Write the key into the bundle file in PKCS 8 PEM form.")
    val key = privateKeyOf(keyBlock.second)
    requireMatching(chain.first(), key)
    return Identity(chain.toTypedArray(), key)
}

private fun requireMatching(leaf: X509Certificate, key: PrivateKey) {
    val algorithm = when (key.algorithm) {
        "EC" -> "SHA256withECDSA"
        "RSA" -> "SHA256withRSA"
        else -> throw IllegalStateException(
            "the TLS bundle holds a ${key.algorithm} key, which the provider cannot check against its certificate. Write an EC or RSA key in PKCS 8 PEM form into the bundle file.",
        )
    }
    val probe = "kore-bundle-check".toByteArray()
    val signed = Signature.getInstance(algorithm).apply { initSign(key); update(probe) }.sign()
    val verified = Signature.getInstance(algorithm).apply { initVerify(leaf.publicKey); update(probe) }.verify(signed)
    check(verified) {
        "the TLS bundle holds a private key that does not match its server certificate. Write the certificate and the key of one pair into the bundle file."
    }
}

private fun trustManagerOf(purpose: String, text: String): X509ExtendedTrustManager {
    val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
    pemBlocks(text).filter { it.first == "CERTIFICATE" }.forEachIndexed { index, block ->
        store.setCertificateEntry("${purpose.lowercase().replace(' ', '-')}-ca-$index", certificateOf(block.second))
    }
    check(store.size() > 0) {
        "the $purpose file has no CERTIFICATE block. Write the CA certificate into the file in PEM form."
    }
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
    return factory.trustManagers.filterIsInstance<X509ExtendedTrustManager>().first()
}

private fun privateKeyOf(der: ByteArray): PrivateKey {
    val spec = PKCS8EncodedKeySpec(der)
    for (algorithm in listOf("EC", "RSA")) {
        val key = try {
            KeyFactory.getInstance(algorithm).generatePrivate(spec)
        } catch (notThisAlgorithm: InvalidKeySpecException) {
            null
        }
        if (key != null) return key
    }
    throw IllegalStateException("the TLS key is neither EC nor RSA in PKCS 8 form. Write the key as a PRIVATE KEY block.")
}

private fun keyManagerFactory(manager: KeyManager): KeyManagerFactory =
    object : KeyManagerFactory(
        object : KeyManagerFactorySpi() {
            override fun engineInit(keyStore: KeyStore?, password: CharArray?) = Unit

            override fun engineInit(params: ManagerFactoryParameters?) = Unit

            override fun engineGetKeyManagers(): Array<KeyManager> = arrayOf(manager)
        },
        Security.getProviders().first(),
        "reloading-key-manager",
    ) {}

private fun trustManagerFactory(manager: TrustManager): TrustManagerFactory =
    object : TrustManagerFactory(
        object : TrustManagerFactorySpi() {
            override fun engineInit(keyStore: KeyStore?) = Unit

            override fun engineInit(params: ManagerFactoryParameters?) = Unit

            override fun engineGetTrustManagers(): Array<TrustManager> = arrayOf(manager)
        },
        Security.getProviders().first(),
        "reloading-trust-manager",
    ) {}
