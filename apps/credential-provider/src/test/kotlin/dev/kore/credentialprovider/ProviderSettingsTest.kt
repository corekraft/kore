package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration

class ProviderSettingsTest {
    @TempDir
    lateinit var dir: Path

    private val defaultServiceAccountToken = "/var/run/secrets/kubernetes.io/serviceaccount/token"
    private val projectedToken = "/var/run/secrets/openbao/token"
    private val exchangeSettings = mapOf(
        GrantsSettings.TOKEN_ENDPOINT to "https://keycloak.example:8443/realms/platform/protocol/openid-connect/token",
        GrantsSettings.CLIENT_ID to "credential-provider",
    )

    private fun env(openBaoToken: String?): Map<String, String> = buildMap {
        put(ProviderSettings.ENABLED, "true")
        put(ProviderSettings.TLS_BUNDLE, "/run/servicedns/credential-bundle.pem")
        put(ProviderSettings.CLIENT_CA, "/run/podidentity/trust-bundle.pem")
        put(ProviderSettings.ATESPACE, "ate-demo-sandbox")
        put(GrantsSettings.URL, "https://credential-grants.kore-credential-provider.svc:8080")
        put(ProviderSettings.OPENBAO_ADDRESS, "https://openbao.kore-credential-provider.svc:8200")
        if (openBaoToken != null) put(ProviderSettings.OPENBAO_TOKEN_FILE, openBaoToken)
    }

    @Test
    fun `refuses the default ServiceAccount token as the OpenBao token file`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(defaultServiceAccountToken))
        }
        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE))
        assertEquals(true, failure.message!!.contains("projected token"))
    }

    @Test
    fun `refuses an unset OpenBao token file, because no default names a token`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(null))
        }
        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE))
        assertEquals(false, failure.message!!.contains("serviceaccount"))
    }

    @Test
    fun `reads the OpenBao token file that the environment sets`() {
        val settings = ProviderSettings.from(env(projectedToken))
        assertEquals(Path.of(projectedToken), settings.openBao!!.tokenFile)
    }

    @Test
    fun `reads the Grants address through the Grants settings, so both name it the same way`() {
        val settings = ProviderSettings.from(env(projectedToken))
        assertEquals(GrantsSettings.from(env(projectedToken)), settings.grants)
    }

    @Test
    fun `is off when no environment variable names it`() {
        val settings = ProviderSettings.from(emptyMap())

        assertEquals(false, settings.enabled)
        assertEquals(null, settings.openBao)
        assertEquals(null, settings.grants)
    }

    @Test
    fun `refuses an enabled value that is neither true nor false, and names the variable`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(mapOf(ProviderSettings.ENABLED to "yes"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.ENABLED))
    }

    @Test
    fun `refuses the service account token under its directory, however the path is written`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env("/run/secrets/kubernetes.io/serviceaccount/token"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE))
    }

    @Test
    fun `refuses the service account token given as a relative path to its directory`() {
        val relative = Path.of("").toAbsolutePath().relativize(Path.of("/run/secrets/kubernetes.io/serviceaccount/token"))

        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(relative.toString()))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE))
    }

    @Test
    fun `refuses a timeout of zero seconds, and names the variable`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_TIMEOUT_SECONDS to "0"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TIMEOUT_SECONDS))
    }

    @Test
    fun `refuses an OpenBao timeout above 3 seconds, and names the variable and the bound`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_TIMEOUT_SECONDS to "4"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_TIMEOUT_SECONDS))
        assertEquals(true, failure.message!!.contains("from 1 to 3"))
    }

    @Test
    fun `accepts an OpenBao timeout of 3 seconds, the largest that fits under the fetch limit`() {
        val settings = ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_TIMEOUT_SECONDS to "3"))

        assertEquals(Duration.ofSeconds(3), settings.openBao!!.timeout)
    }

    @Test
    fun `refuses a port outside 1 to 65535, and names the variable`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.PORT to "70000"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.PORT))
    }

    @Test
    fun `names what an unset required variable holds, so the reader knows the value to set`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) - ProviderSettings.TLS_BUNDLE)
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.TLS_BUNDLE))
        assertEquals(true, failure.message!!.contains("PEM file"))
    }

    @Test
    fun `refuses an OpenBao address with no http or https scheme, names the variable, and does not repeat the address`() {
        val value = "openbao.example:8200"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to value))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ADDRESS))
        assertEquals(true, failure.message!!.contains("http"))
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses an OpenBao address that does not parse, names the variable, and keeps the value and the parse failure out of the error`() {
        val value = "http://[not-an-address"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to value))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ADDRESS))
        assertFalse(failure.message!!.contains("not-an-address"), failure.message)
        assertNull(failure.cause)
    }

    @Test
    fun `refuses a plain http OpenBao address, names the setting that chooses it, and does not repeat the address`() {
        val value = "http://openbao.example:8200"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to value))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ALLOW_HTTP))
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses an OpenBao address with user information, and names the variable without repeating the user or the password`() {
        val user = "fake-" + "user"
        val password = "not-a-real-" + "password"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(
                env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "https://$user:$password@openbao.example:8200"),
            )
        }

        assertTrue(failure.message!!.contains(ProviderSettings.OPENBAO_ADDRESS), failure.message)
        assertTrue(failure.message!!.contains("user information"), failure.message)
        assertFalse(failure.message!!.contains(password), failure.message)
        assertFalse(failure.message!!.contains(user), failure.message)
    }

    @Test
    fun `refuses a Grants address with user information when the provider starts, and does not repeat it`() {
        val user = "fake-" + "user"
        val password = "not-a-real-" + "password"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(
                env(projectedToken) + (GrantsSettings.URL to "https://$user:$password@grants.example:8080"),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertFalse(failure.message!!.contains(password), failure.message)
        assertFalse(failure.message!!.contains(user), failure.message)
    }

    @Test
    fun `accepts a plain http OpenBao address when the setting chooses it on purpose`() {
        val settings = ProviderSettings.from(
            env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "http://openbao:8200") +
                (ProviderSettings.OPENBAO_ALLOW_HTTP to "true"),
        )

        assertEquals("http://openbao:8200", settings.openBao!!.address.toString())
    }

    @Test
    fun `stops at start with a plain http token endpoint and names the setting`() {
        val value = "http://keycloak.example:8443/realms/platform/protocol/openid-connect/token"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(
                env(projectedToken) + mapOf(
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to value,
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
                ),
            )
        }

        assertTrue(
            failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"),
            failure.message,
        )
        assertTrue(failure.message!!.contains("plain http"), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `stops at start when the Grants token file and the token exchange settings are both set, and names both settings`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(
                env(projectedToken) + mapOf(
                    GrantsSettings.TOKEN_FILE to "/run/grants/token",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to
                        "https://keycloak.example:8443/realms/platform/protocol/openid-connect/token",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
                ),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.TOKEN_FILE), failure.message)
        assertTrue(failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"), failure.message)
    }

    @Test
    fun `refuses an OpenBao token file that is a symbolic link to the default ServiceAccount directory`() {
        val root = dir.toRealPath()
        val defaultDir = Files.createDirectories(root.resolve("serviceaccount"))
        Files.writeString(defaultDir.resolve("token"), "token")
        val link = Files.createSymbolicLink(root.resolve("openbao-token"), defaultDir.resolve("token"))

        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(link.toString()), serviceAccountDirs = listOf(defaultDir))
        }

        assertTrue(failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE), failure.message)
    }

    @Test
    fun `refuses an OpenBao token file written with a parent step that reaches the default ServiceAccount directory`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env("/var/run/secrets/openbao/../kubernetes.io/serviceaccount/token"))
        }

        assertTrue(failure.message!!.contains(ProviderSettings.OPENBAO_TOKEN_FILE), failure.message)
    }

    @Test
    fun `refuses a Grants assertion file that is a symbolic link to the default ServiceAccount directory, and names the Grants setting`() {
        val root = dir.toRealPath()
        val defaultDir = Files.createDirectories(root.resolve("serviceaccount"))
        Files.writeString(defaultDir.resolve("token"), "token")
        val link = Files.createSymbolicLink(root.resolve("assertion-token"), defaultDir.resolve("token"))

        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(
                env(projectedToken) + exchangeSettings + (GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to link.toString()),
                serviceAccountDirs = listOf(defaultDir),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE), failure.message)
    }
}
