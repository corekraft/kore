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

class GrantsSettingsTest {
    @TempDir
    lateinit var dir: Path
    @Test
    fun `reads the address of Grants and the token file from the environment`() {
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                GrantsSettings.TOKEN_FILE to "/run/grants/token",
            ),
        )

        assertEquals(java.net.URI.create("https://credential-grants.kore-credential-provider.svc:8080"), settings.url)
        assertEquals(Path.of("/run/grants/token"), settings.tokenFile)
    }

    @Test
    fun `keeps the settings of main when the CA file setting is empty`() {
        val base = mapOf(
            GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
            GrantsSettings.TOKEN_FILE to "/run/grants/token",
        )

        assertEquals(GrantsSettings.from(base), GrantsSettings.from(base + (GrantsSettings.CA_FILE to "")))
    }

    @Test
    fun `refuses to start when the CA file does not exist, names the path and keeps the token out of the failure`() {
        val token = "token-${java.util.UUID.randomUUID()}"
        val tokenFile = Files.writeString(dir.resolve("token"), token)
        val missing = dir.resolve("no-such-grants-ca.pem")
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                GrantsSettings.TOKEN_FILE to tokenFile.toString(),
                GrantsSettings.CA_FILE to missing.toString(),
            ),
        )

        val failure = assertThrows(IllegalStateException::class.java) { settings.workerGrants() }

        assertTrue(failure.message!!.contains(missing.toString()), failure.message)
        assertTrue(failure.message!!.contains(GrantsSettings.CA_FILE), failure.message)
        assertTrue(failure.message!!.contains("CA that signs the certificates of Grants"), failure.message)
        assertFalse(failure.message!!.contains(token), failure.message)
    }

    @Test
    fun `has no token file when the environment names none`() {
        val settings = GrantsSettings.from(mapOf(GrantsSettings.URL to "https://credential-grants:8080"))

        assertNull(settings.tokenFile)
    }

    @Test
    fun `refuses a missing address and names the variable to set`() {
        val failure = assertThrows(IllegalArgumentException::class.java) { GrantsSettings.from(emptyMap()) }

        assertEquals(
            "KORE_CREDENTIAL_PROVIDER_GRANTS_URL is not set. Set it to the address of Grants, such as https://credential-grants.kore-credential-provider.svc:8080.",
            failure.message,
        )
    }

    @Test
    fun `refuses an address with no http or https scheme, and names the variable without repeating the address`() {
        val value = "grants.example:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses a plain http address, and names the variable and an https address to set, without repeating the address`() {
        val value = "http://grants.example:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertTrue(failure.message!!.contains("plain http"), failure.message)
        assertTrue(failure.message!!.contains("https://"), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses an address that does not parse, and keeps the parse failure and the value out of the error`() {
        val value = "https://grants with space:9123"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to value))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertFalse(failure.message!!.contains("grants with space"), failure.message)
        assertNull(failure.cause)
    }

    @Test
    fun `refuses an address with user information, and names the variable without repeating the user or the password`() {
        val user = "fake-" + "user"
        val password = "not-a-real-" + "password"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(mapOf(GrantsSettings.URL to "https://$user:$password@grants.example:9123"))
        }

        assertTrue(failure.message!!.contains(GrantsSettings.URL), failure.message)
        assertTrue(failure.message!!.contains("user information"), failure.message)
        assertFalse(failure.message!!.contains(password), failure.message)
        assertFalse(failure.message!!.contains(user), failure.message)
    }

    @Test
    fun `without the new exchange settings the Grants settings equal main and keep the static token file`() {
        val base = mapOf(
            GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
            GrantsSettings.TOKEN_FILE to "/run/grants/token",
            GrantsSettings.CA_FILE to "/run/grants/ca.pem",
        )

        assertEquals(
            GrantsSettings(
                java.net.URI.create("https://credential-grants.kore-credential-provider.svc:8080"),
                Path.of("/run/grants/token"),
                Path.of("/run/grants/ca.pem"),
            ),
            GrantsSettings.from(base),
        )
        assertEquals(
            GrantsSettings.from(base),
            GrantsSettings.from(
                base + mapOf(
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to "",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "",
                ),
            ),
        )
    }

    @Test
    fun `refuses to start with a plain http token endpoint and names the variable and an https address`() {
        val value = "http://keycloak.example:8443/realms/platform/protocol/openid-connect/token"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to value,
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
                ),
            )
        }

        assertTrue(failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"), failure.message)
        assertTrue(failure.message!!.contains("plain http"), failure.message)
        assertTrue(failure.message!!.contains("https://"), failure.message)
        assertFalse(failure.message!!.contains(value), failure.message)
    }

    @Test
    fun `refuses a partial exchange setting and names the missing variable to set`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to
                        "https://keycloak.example:8443/realms/platform/protocol/openid-connect/token",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                ),
            )
        }

        assertTrue(
            failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE"),
            failure.message,
        )
        assertTrue(failure.message!!.contains("Set it to"), failure.message)
    }

    @Test
    fun `refuses a token endpoint that does not parse, without repeating the value or its parse failure`() {
        val value = "https://keycloak with space:8443/token"
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to value,
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
                ),
            )
        }

        assertTrue(failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"), failure.message)
        assertFalse(failure.message!!.contains("keycloak with space"), failure.message)
        assertNull(failure.cause)
    }

    @Test
    fun `reads the token endpoint, the client id and the projected token file of Grants`() {
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                GrantsSettings.CA_FILE to "/run/grants/ca.pem",
                "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT" to
                    "https://keycloak.example:8443/realms/platform/protocol/openid-connect/token",
                "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
            ),
        )

        assertEquals(
            java.net.URI.create("https://keycloak.example:8443/realms/platform/protocol/openid-connect/token"),
            settings.tokenEndpoint,
        )
        assertEquals("credential-provider", settings.clientId)
        assertEquals(Path.of("/run/keycloak/token"), settings.serviceAccountTokenFile)
        assertEquals(Path.of("/run/grants/ca.pem"), settings.caFile)
    }

    @Test
    fun `refuses to start when the Grants token file and the token exchange settings are both set, and names both settings`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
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
        assertTrue(failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"), failure.message)
        assertTrue(failure.message!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE"), failure.message)
    }

    @Test
    fun `names the kore-local realm issuer host in the example token endpoint, so the token carries the issuer Grants checks`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID" to "credential-provider",
                    "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE" to "/run/keycloak/token",
                ),
            )
        }

        assertTrue(
            failure.message!!.contains("https://keycloak.platform.kore.internal/realms/platform/protocol/openid-connect/token"),
            failure.message,
        )
        assertFalse(failure.message!!.contains("keycloak.kore-identity.svc"), failure.message)
    }

    private val exchangeEnv = mapOf(
        GrantsSettings.URL to "https://credential-grants.kore-credential-provider.svc:8080",
        GrantsSettings.TOKEN_ENDPOINT to "https://keycloak.platform.kore.internal/realms/platform/protocol/openid-connect/token",
        GrantsSettings.CLIENT_ID to "spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider",
    )

    @Test
    fun `refuses the default ServiceAccount token as the assertion file, and names the setting and the fix`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                exchangeEnv + (GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to "/var/run/secrets/kubernetes.io/serviceaccount/token"),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE), failure.message)
        assertTrue(failure.message!!.contains("projected token"), failure.message)
    }

    @Test
    fun `refuses the default ServiceAccount token written with a parent step in its path, and names the setting`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                exchangeEnv + (
                    GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to
                        "/var/run/secrets/openbao/../kubernetes.io/serviceaccount/token"
                    ),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE), failure.message)
    }

    @Test
    fun `refuses a symbolic link to the default ServiceAccount token, and names the setting`() {
        val root = dir.toRealPath()
        val defaultDir = Files.createDirectories(root.resolve("serviceaccount"))
        Files.writeString(defaultDir.resolve("token"), "token")
        val link = Files.createSymbolicLink(root.resolve("assertion-token"), defaultDir.resolve("token"))

        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                exchangeEnv + (GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to link.toString()),
                serviceAccountDirs = listOf(defaultDir),
            )
        }

        assertTrue(failure.message!!.contains(GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE), failure.message)
    }

    @Test
    fun `refuses an assertion file that cannot be resolved for a reason other than a missing file, and names the setting`() {
        val root = dir.toRealPath()
        val first = root.resolve("first-token")
        val second = root.resolve("second-token")
        Files.createSymbolicLink(first, second)
        Files.createSymbolicLink(second, first)

        val failure = assertThrows(IllegalArgumentException::class.java) {
            GrantsSettings.from(
                exchangeEnv + (GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to first.toString()),
            )
        }

        assertEquals(
            "${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} cannot be resolved at $first (FileSystemException), so the provider cannot show that it is not the default ServiceAccount token. " +
                "Mount a projected token with the audience of the realm token endpoint, and set ${GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE} to its path.",
            failure.message,
        )
    }

    @Test
    fun `reads the token CA file of the realm token endpoint apart from the CA file of Grants`() {
        val settings = GrantsSettings.from(
            exchangeEnv + mapOf(
                GrantsSettings.CA_FILE to "/run/grants/ca.pem",
                GrantsSettings.TOKEN_CA_FILE to "/run/realm/ca.pem",
                GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to "/run/keycloak/token",
            ),
        )

        assertEquals(Path.of("/run/grants/ca.pem"), settings.caFile)
        assertEquals(Path.of("/run/realm/ca.pem"), settings.tokenCaFile)
    }

    @Test
    fun `keeps the token CA file unset when the setting is blank, so the realm uses the system roots`() {
        val base = exchangeEnv + (GrantsSettings.SERVICE_ACCOUNT_TOKEN_FILE to "/run/keycloak/token")

        assertNull(GrantsSettings.from(base + (GrantsSettings.TOKEN_CA_FILE to "")).tokenCaFile)
        assertEquals(GrantsSettings.from(base), GrantsSettings.from(base + (GrantsSettings.TOKEN_CA_FILE to "")))
    }
}
