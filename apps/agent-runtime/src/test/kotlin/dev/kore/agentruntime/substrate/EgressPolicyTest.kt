package dev.kore.agentruntime.substrate

import java.io.ByteArrayInputStream
import java.io.InputStream
import java.lang.reflect.InvocationTargetException
import java.net.URL
import java.net.URLConnection
import java.net.URLStreamHandler
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml
import tools.jackson.databind.json.JsonMapper

class EgressPolicyTest {
    private val grantHost = "recording-api.kore-credential-provider.svc"
    private val grant = Grant("made-up-payments", grantHost, 80, "Authorization")

    @Test
    fun `refuses a wildcard, a port, an address and a line that is no host name, and says what to write`() {
        val refused = listOf("*", "*.claude.ai", "claude.ai:443", "claude.ai 80", "https://claude.ai", "10.0.0.1", "localhost")

        for (line in refused) {
            val hosts = listOf("claude.ai", line)
            val failed = assertThrows(IllegalArgumentException::class.java, { EgressPolicy(hosts) }, line)

            assertTrue("sandbox-egress-hosts.txt" in failed.message.orEmpty(), failed.message)
            assertTrue("one full host name on each line" in failed.message.orEmpty(), failed.message)
        }
    }

    @Test
    fun `refuses an empty list, so no agent sandbox starts with nothing to hold it to`() {
        val failed = assertThrows(IllegalArgumentException::class.java) { EgressPolicy(emptyList()) }

        assertTrue("names no host" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `refuses a grant host with a suffix, a dot at the end or a port, and says what to write`() {
        val refused = listOf(
            "$grantHost.cluster.local",
            "$grantHost.",
            "$grantHost:80",
        )

        for (host in refused) {
            val failed = assertThrows(
                IllegalArgumentException::class.java,
                { EgressPolicy(listOf("claude.ai"), mapOf("made-up-payments" to grant.copy(host = host))) },
                host,
            )

            assertTrue("sandbox-grants.yaml" in failed.message.orEmpty(), failed.message)
            assertTrue("full Service name of the receiver" in failed.message.orEmpty(), failed.message)
        }
    }

    @Test
    fun `the list that the service holds gives its four hosts on port 443 only`() {
        val hosts = """["api.anthropic.com","claude.ai","platform.claude.com","downloads.claude.ai"]"""

        assertEquals(
            """{"metadata":{"atespace":"trial-space","name":"default"},""" +
                """"rules":[{"tlsPassthrough":{"hostnames":$hosts,"ports":{"numbers":[443]}}}]}""",
            EgressPolicy.listed().manifest("trial-space"),
        )
    }

    @Test
    fun `a sandbox with no grant gets a policy that refuses the grant host and port 80`() {
        val manifest = EgressPolicy.listed().manifest("trial-space")

        assertFalse(grantHost in manifest, manifest)
        assertFalse("\"http\"" in manifest, manifest)
        assertFalse(""""numbers":[80]""" in manifest, manifest)
    }

    @Test
    fun `a sandbox with the grant gets one http rule for that host and port with the grant header`() {
        val uri = "ate-secret://kore/acme/made-up-payments"

        assertEquals(
            """{"metadata":{"atespace":"trial-space","name":"default"},"rules":[""" +
                """{"tlsPassthrough":{"hostnames":["api.anthropic.com","claude.ai","platform.claude.com","downloads.claude.ai"],"ports":{"numbers":[443]}}},""" +
                """{"http":{"hostnames":["$grantHost"],"ports":{"numbers":[80]},"effects":{"replaceHeaders":[{"header":"Authorization","prefix":"Bearer ","credentialUri":"$uri"}]}}}]}""",
            EgressPolicy.listed().manifest("trial-space", "made-up-payments", uri),
        )
    }

    @Test
    fun `the one grant list holds the Service port, the pod port and the fixed address that the gateway uses`() {
        val text = checkNotNull(javaClass.getResource("/sandbox-grants.yaml")).readText()

        assertTrue("port: 80" in text, text)
        assertTrue("podPort: 8080" in text, text)
        assertTrue("address: 10.96.0.60" in text, text)
    }

    @Test
    fun `the grant list and the actor policy use the same host and port form`() {
        val text = checkNotNull(javaClass.getResource("/sandbox-grants.yaml")).readText()
        val manifest = EgressPolicy.listed().manifest("trial-space", "made-up-payments", "ate-secret://kore/acme/made-up-payments")

        assertTrue("host: $grantHost" in text, text)
        assertTrue("port: 80" in text, text)
        assertTrue("""{"http":{"hostnames":["$grantHost"],"ports":{"numbers":[80]}""" in manifest, manifest)
    }

    @Test
    fun `a grant with no credential uri is refused, and says what to write`() {
        val failed = assertThrows(IllegalArgumentException::class.java) {
            EgressPolicy.listed().manifest("trial-space", "made-up-payments")
        }

        assertTrue("credential URI" in failed.message.orEmpty(), failed.message)
        assertTrue("ate-secret://kore/<suborg>/<grant>" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a sandbox with the grant holds the exact policy of that grant and its uri`() {
        val uri = "ate-secret://kore/acme/made-up-payments"
        val live = json.readTree(EgressPolicy.listed().manifest("trial-space", "made-up-payments", uri))

        assertTrue(EgressPolicy.listed().isHeldBy(live, "made-up-payments", uri))
    }

    @Test
    fun `a sandbox with no grant holds only the TLS rule`() {
        val egress = EgressPolicy.listed()

        assertTrue(egress.isHeldBy(json.readTree(egress.manifest("trial-space"))))
        assertFalse(egress.isHeldBy(json.readTree(egress.manifest("trial-space")), "made-up-payments", "ate-secret://kore/acme/made-up-payments"))
    }

    @Test
    fun `a policy with another host, port, uri, grant or header is not held, and the grant is compared by its uri`() {
        val uri = "ate-secret://kore/acme/made-up-payments"
        val egress = EgressPolicy.listed()
        val exact = egress.manifest("trial-space", "made-up-payments", uri)
        val other = listOf(
            exact.replace(grantHost, "other.kore-credential-provider.svc"),
            exact.replace("\"numbers\":[80]", "\"numbers\":[8080]"),
            exact.replace(uri, "ate-secret://kore/other/made-up-payments"),
            exact.replace("made-up-payments", "made-up-other"),
            exact.replace("\"header\":\"Authorization\"", "\"header\":\"X-Other\""),
            egress.manifest("trial-space"),
        )

        for (manifest in other) {
            assertFalse(egress.isHeldBy(json.readTree(manifest), "made-up-payments", uri), manifest)
        }
    }

    private val json = JsonMapper.builder().build()

    @Test
    fun `the grant list holds only host, port, podPort, address and header for each grant, and no value`() {
        val text = checkNotNull(javaClass.getResource("/sandbox-grants.yaml")).readText()
        val grants = (Yaml().load<Map<String, Any?>>(text)["grants"] as Map<*, *>).values

        for (entry in grants) {
            val keys = (entry as Map<*, *>).keys.map { it as String }.toSet()

            assertEquals(setOf("host", "port", "podPort", "address", "header"), keys, text)
        }
    }

    @Test
    fun `refuses a grant port that is no Int, so a fractional and a too-large number get the no-port error`() {
        for (port in listOf("80.5", "4294967376")) {
            val failed = assertThrows(IllegalArgumentException::class.java) {
                EgressPolicy.readGrants(
                    """
                    grants:
                      made-up-payments:
                        host: $grantHost
                        port: $port
                        header: Authorization
                    """.trimIndent(),
                )
            }

            assertEquals(
                "sandbox-grants.yaml gives grant made-up-payments no port. Write a TCP port from 1 to 65535 on the port line.",
                failed.message,
            )
        }
    }

    @Test
    fun `refuses a start with a grant that the list does not name, and says what to do`() {
        val failed = assertThrows(IllegalArgumentException::class.java) {
            EgressPolicy(listOf("claude.ai"), mapOf("made-up-payments" to grant)).manifest("trial-space", "other")
        }

        assertTrue("No grant named \"other\"" in failed.message.orEmpty(), failed.message)
        assertTrue("Add the grant to sandbox-grants.yaml" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a start with no grant name and a broken grant file gives the main manifest byte for byte`() {
        val hosts = """["api.anthropic.com","claude.ai","platform.claude.com","downloads.claude.ai"]"""
        val mainManifest =
            """{"metadata":{"atespace":"trial-space","name":"default"},""" +
                """"rules":[{"tlsPassthrough":{"hostnames":$hosts,"ports":{"numbers":[443]}}}]}"""

        assertEquals(mainManifest, noGrantManifest("grants: [unterminated"))
    }

    @Test
    fun `a start with a grant name and a broken grant file stops with the no YAML message`() {
        val failed = startWithGrantFailure("grants: [unterminated", "made-up-payments")

        assertEquals(
            "sandbox-grants.yaml is no YAML, so no agent sandbox starts. " +
                "Write grants as a map of grant name to host, port and header.",
            failed.message,
        )
    }

    @Test
    fun `a start with no grant name and a missing grant file gives the main manifest byte for byte`() {
        val hosts = """["api.anthropic.com","claude.ai","platform.claude.com","downloads.claude.ai"]"""
        val mainManifest =
            """{"metadata":{"atespace":"trial-space","name":"default"},""" +
                """"rules":[{"tlsPassthrough":{"hostnames":$hosts,"ports":{"numbers":[443]}}}]}"""

        assertEquals(mainManifest, noGrantManifest(null))
    }

    @Test
    fun `a start with a grant name and a missing grant file stops with the no file message`() {
        val failed = startWithGrantFailure(null, "made-up-payments")

        assertEquals(
            "The service holds no sandbox-grants.yaml, so no agent sandbox starts. " +
                "Build the service from the repository again.",
            failed.message,
        )
    }

    private fun noGrantManifest(grantFile: String?): String {
        val type = GrantFileClassLoader(EgressPolicy::class.java.classLoader, grantFile)
            .loadClass("dev.kore.agentruntime.substrate.EgressPolicy")
        val listed = try {
            val companion = type.getDeclaredField("Companion").apply { isAccessible = true }.get(null)
            companion.javaClass.getMethod("listed").invoke(companion)
        } catch (failed: InvocationTargetException) {
            throw failed.targetException
        }
        return try {
            type.getMethod(
                "manifest",
                String::class.java,
                String::class.java,
                String::class.java,
            ).invoke(listed, "trial-space", null, null) as String
        } catch (failed: InvocationTargetException) {
            throw failed.targetException
        }
    }

    private fun startWithGrantFailure(grantFile: String?, grantName: String): Throwable {
        val type = GrantFileClassLoader(EgressPolicy::class.java.classLoader, grantFile)
            .loadClass("dev.kore.agentruntime.substrate.EgressPolicy")
        try {
            val companion = type.getDeclaredField("Companion").apply { isAccessible = true }.get(null)
            val listed = companion.javaClass.getMethod("listed").invoke(companion)
            type.getMethod(
                "manifest",
                String::class.java,
                String::class.java,
                String::class.java,
            ).invoke(listed, "trial-space", grantName, null)
        } catch (failed: InvocationTargetException) {
            return failed.targetException
        }
        throw AssertionError("A start with grant $grantName did not stop.")
    }

    private class GrantFileClassLoader(
        private val delegate: ClassLoader,
        private val grantFile: String?,
    ) : ClassLoader(delegate) {
        override fun loadClass(name: String, resolve: Boolean): Class<*> {
            if (!name.startsWith("dev.kore.agentruntime.substrate.EgressPolicy") &&
                name != "dev.kore.agentruntime.substrate.Grant"
            ) {
                return super.loadClass(name, resolve)
            }
            synchronized(getClassLoadingLock(name)) {
                findLoadedClass(name)?.let { loaded ->
                    if (resolve) resolveClass(loaded)
                    return loaded
                }
                val path = name.replace('.', '/') + ".class"
                val bytes = delegate.getResourceAsStream(path)?.use { it.readBytes() }
                    ?: throw ClassNotFoundException(name)
                val loaded = defineClass(name, bytes, 0, bytes.size)
                if (resolve) resolveClass(loaded)
                return loaded
            }
        }

        override fun getResource(name: String): URL? {
            if (name == "sandbox-grants.yaml") return grantFile?.let { memoryUrl(it) }
            return super.getResource(name)
        }

        override fun getResourceAsStream(name: String): InputStream? {
            if (name == "sandbox-grants.yaml") return grantFile?.let { ByteArrayInputStream(it.toByteArray()) }
            return super.getResourceAsStream(name)
        }

        private fun memoryUrl(text: String): URL =
            URL(null, "memory:grants", object : URLStreamHandler() {
                override fun openConnection(url: URL): URLConnection = object : URLConnection(url) {
                    override fun connect() {}

                    override fun getInputStream(): InputStream = ByteArrayInputStream(text.toByteArray())
                }
            })
    }
}
