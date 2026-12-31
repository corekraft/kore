package dev.kore.grants

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.time.Duration
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.WebApplicationType
import org.springframework.boot.autoconfigure.EnableAutoConfiguration
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

private const val MOUNT_PATH = "/var/run/secrets/grants-tls"
private const val CERTIFICATE_VARIABLE = "SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_CERTIFICATE"
private const val KEY_VARIABLE = "SPRING_SSL_BUNDLE_PEM_SERVING_KEYSTORE_PRIVATEKEY"
private const val RELOAD_VARIABLE = "SPRING_SSL_BUNDLE_PEM_SERVING_RELOADONUPDATE"

class WorkloadChartTlsTest {
    private val template = Path.of("charts/workload/templates/grants.yaml").toFile().readText()

    @Test
    fun `the chart sets the four serving TLS variables`() {
        val names = Regex("""- name: (\w*SSL\w*)""").findAll(template).map { it.groupValues[1] }.toList()
        assertEquals(listOf("SERVER_SSL_BUNDLE", CERTIFICATE_VARIABLE, KEY_VARIABLE, RELOAD_VARIABLE), names)
        assertEquals("serving", chartValue("SERVER_SSL_BUNDLE"))
        assertEquals("file:$MOUNT_PATH/tls.crt", chartValue(CERTIFICATE_VARIABLE))
        assertEquals("file:$MOUNT_PATH/tls.key", chartValue(KEY_VARIABLE))
        assertEquals("true", chartValue(RELOAD_VARIABLE))
    }

    @Test
    fun `the serving TLS configuration answers HTTPS and gives no normal answer on plain HTTP`(@TempDir folder: Path) {
        val (certificate, key) = certificateAndKey(folder)
        withHttpsServer(certificate, key) { port ->
            val client = HttpClient.newBuilder().sslContext(trust(certificate)).build()
            val secure = request(client, "https", port)
            assertEquals(200, secure.statusCode())
            assertEquals("ok", secure.body())
            val plain = runCatching { request(HttpClient.newHttpClient(), "http", port) }
            assertTrue(plain.isFailure || plain.getOrNull()?.statusCode() != 200)
        }
    }

    @Test
    fun `both probes ask for HTTPS`() {
        assertEquals("HTTPS", probeScheme("livenessProbe"))
        assertEquals("HTTPS", probeScheme("readinessProbe"))
    }

    @Test
    fun `the TLS paths stay under the read-only tls mount of the grants-tls Secret`() {
        val paths = listOf(chartValue(CERTIFICATE_VARIABLE), chartValue(KEY_VARIABLE)).map { it.removePrefix("file:") }
        assertTrue(paths.all { it.startsWith("$MOUNT_PATH/") }, "A TLS path is outside $MOUNT_PATH: $paths")
        assertTrue(template.contains("{name: tls, mountPath: $MOUNT_PATH, readOnly: true}"))
        assertTrue(template.contains("{name: tls, secret: {secretName: grants-tls}}"))
    }

    private fun chartValue(name: String): String {
        val match = Regex("""- name: $name\n\s+value: "?([^"\n]+)"?""").find(template)
        return checkNotNull(match) { "The chart has no environment variable $name" }.groupValues[1]
    }

    private fun probeScheme(probe: String): String {
        val match = Regex("""$probe:\s*\n\s+httpGet: \{[^}]*scheme: ([A-Z]+)""").find(template)
        return checkNotNull(match) { "The chart has no scheme in $probe" }.groupValues[1]
    }

    private fun certificateAndKey(folder: Path): Pair<Path, Path> {
        val certificate = folder.resolve("tls.crt")
        val key = folder.resolve("tls.key")
        val openssl = ProcessBuilder(
            "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
            "-keyout", key.toString(), "-out", certificate.toString(),
            "-days", "1", "-subj", "/CN=localhost",
            "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
        ).redirectErrorStream(true).start()
        val output = openssl.inputStream.readAllBytes().decodeToString()
        assertEquals(0, openssl.waitFor(), "openssl failed: $output")
        return certificate to key
    }

    private fun withHttpsServer(certificate: Path, key: Path, test: (Int) -> Unit) {
        val context = SpringApplicationBuilder(WebOnlyApplication::class.java)
            .web(WebApplicationType.SERVLET)
            .properties(
                "server.port=0",
                "server.ssl.bundle=serving",
                "spring.ssl.bundle.pem.serving.keystore.certificate=file:$certificate",
                "spring.ssl.bundle.pem.serving.keystore.private-key=file:$key",
                "spring.ssl.bundle.pem.serving.reload-on-update=true",
            )
            .run()
        context.use {
            val port = checkNotNull(it.environment.getProperty("local.server.port")).toInt()
            test(port)
        }
    }

    private fun trust(certificate: Path): SSLContext {
        val factory = CertificateFactory.getInstance("X.509")
        val trusted = Files.newInputStream(certificate).use { factory.generateCertificate(it) }
        val store = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null, null)
            setCertificateEntry("grants", trusted)
        }
        val managers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }
        return SSLContext.getInstance("TLS").apply { init(null, managers.trustManagers, null) }
    }

    private fun request(client: HttpClient, scheme: String, port: Int): HttpResponse<String> {
        val target = HttpRequest.newBuilder(URI.create("$scheme://localhost:$port/answer"))
            .timeout(Duration.ofSeconds(10))
            .GET()
            .build()
        return client.send(target, HttpResponse.BodyHandlers.ofString())
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = [DataSourceAutoConfiguration::class])
    class WebOnlyApplication {
        @Bean
        fun answerController(): AnswerController = AnswerController()
    }

    @RestController
    class AnswerController {
        @GetMapping("/answer")
        fun answer(): String = "ok"
    }
}
