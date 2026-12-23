package dev.kore.agentruntime.substrate

import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.nio.file.Path
import java.security.KeyStore
import java.util.Base64
import java.util.concurrent.CompletableFuture
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val STORE_PASSWORD = "changeit"

class RouterTlsTest {
    @TempDir
    lateinit var folder: Path

    private fun identity(name: String = "identity", host: String = "localhost"): KeyStore {
        val file = File(folder.toFile(), "$name.p12")
        val keytool = "${System.getProperty("java.home")}/bin/keytool"
        val made = ProcessBuilder(
            keytool, "-genkeypair", "-alias", "id", "-keyalg", "EC", "-groupname", "secp256r1",
            "-dname", "CN=$host", "-ext", "SAN=dns:$host", "-storetype", "PKCS12",
            "-keystore", file.path, "-storepass", STORE_PASSWORD,
        ).inheritIO().start().waitFor()
        check(made == 0)
        return KeyStore.getInstance(file, STORE_PASSWORD.toCharArray())
    }

    private fun pem(label: String, bytes: ByteArray): String {
        val body = Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(bytes)
        return listOf("-----BEGIN", label).joinToString(" ") + "-----\n$body\n-----END $label-----\n"
    }

    @Test
    fun `the client presents its identity from the PEM bundle and trusts only the given authority`() {
        val store = identity()
        val certificate = pem("CERTIFICATE", store.getCertificate("id").encoded)
        val key = pem("PRIVATE KEY", store.getKey("id", STORE_PASSWORD.toCharArray()).encoded)
        val bundle = File(folder.toFile(), "bundle.pem").apply { writeText(key + certificate) }
        val authority = File(folder.toFile(), "ca.pem").apply { writeText(certificate) }

        val keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        keys.init(store, STORE_PASSWORD.toCharArray())
        val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        trust.init(store)
        val context = SSLContext.getInstance("TLS").apply { init(keys.keyManagers, trust.trustManagers, null) }
        val server = context.serverSocketFactory.createServerSocket() as SSLServerSocket
        server.needClientAuth = true
        server.bind(InetSocketAddress("localhost", 0))
        val presented = CompletableFuture.supplyAsync {
            (server.accept() as SSLSocket).use { it.session.peerCertificates.first() }
        }

        server.use {
            RouterTls("localhost:${server.localPort}", bundle.path, authority.path).open().use {
                assertEquals(store.getCertificate("id"), presented.get())
            }
            val other = pem("CERTIFICATE", identity("other").getCertificate("id").encoded)
            authority.writeText(other)
            CompletableFuture.runAsync { (server.accept() as SSLSocket).use { it.startHandshake() } }
            val refused = assertThrows(IOException::class.java) {
                RouterTls("localhost:${server.localPort}", bundle.path, authority.path).open()
            }
            assertTrue(refused.cause is SSLHandshakeException, refused.message)
        }
    }

    @Test
    fun `a key that is not a key names its setting`() {
        val bundle = File(folder.toFile(), "bundle.pem").apply { writeText(pem("PRIVATE KEY", ByteArray(8))) }

        val failed = assertThrows(IOException::class.java) {
            RouterTls("localhost:1", bundle.path, bundle.path).open()
        }

        assertTrue("agent-runtime.substrate.router-credentials" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a bundle with no private key says what the file must hold`() {
        val bundle = File(folder.toFile(), "bundle.pem").apply { writeText("") }

        val failed = assertThrows(IOException::class.java) {
            RouterTls("localhost:1", bundle.path, bundle.path).open()
        }

        assertTrue("agent-runtime.substrate.router-credentials" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `an address that is not host and port names its setting before it connects`() {
        listOf("", "router", "router:https", "router:99999").forEach { address ->
            val failed = assertThrows(IOException::class.java) { RouterTls(address, "none", "none").open() }

            assertTrue("agent-runtime.substrate.router to host:port" in failed.message.orEmpty(), failed.message)
        }
    }

    @Test
    fun `a trusted certificate of another host is refused, and the message names the address`() {
        val store = identity("elsewhere", "elsewhere")
        val certificate = pem("CERTIFICATE", store.getCertificate("id").encoded)
        val key = pem("PRIVATE KEY", store.getKey("id", STORE_PASSWORD.toCharArray()).encoded)
        val bundle = File(folder.toFile(), "bundle.pem").apply { writeText(key + certificate) }
        val keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        keys.init(store, STORE_PASSWORD.toCharArray())
        val context = SSLContext.getInstance("TLS").apply { init(keys.keyManagers, null, null) }
        context.serverSocketFactory.createServerSocket().use { server ->
            server.bind(InetSocketAddress("localhost", 0))
            val address = "localhost:${(server as SSLServerSocket).localPort}"
            CompletableFuture.runAsync { (server.accept() as SSLSocket).use { it.startHandshake() } }

            val refused = assertThrows(IOException::class.java) {
                RouterTls(address, bundle.path, bundle.path).open()
            }

            assertTrue(refused.cause is SSLHandshakeException, refused.message)
            assertTrue(address in refused.message.orEmpty(), refused.message)
            assertTrue("agent-runtime.substrate.router-ca" in refused.message.orEmpty(), refused.message)
        }
    }

    @Test
    fun `an authority file with no certificate names its setting`() {
        val store = identity()
        val certificate = pem("CERTIFICATE", store.getCertificate("id").encoded)
        val key = pem("PRIVATE KEY", store.getKey("id", STORE_PASSWORD.toCharArray()).encoded)
        val bundle = File(folder.toFile(), "bundle.pem").apply { writeText(key + certificate) }
        val empty = File(folder.toFile(), "empty.pem").apply { writeText("") }

        val failed = assertThrows(IOException::class.java) {
            RouterTls("localhost:1", bundle.path, empty.path).open()
        }

        assertTrue("agent-runtime.substrate.router-ca holds no certificate" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a setting that names a folder says that it names no file`() {
        val failed = assertThrows(IOException::class.java) {
            RouterTls("localhost:1", folder.toString(), folder.toString()).open()
        }

        assertTrue("router-credentials names no readable file" in failed.message.orEmpty(), failed.message)
    }
}
