package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.nio.file.Path
import java.time.Duration

class ProviderSettingsTest {
    private val defaultServiceAccountToken = "/var/run/secrets/kubernetes.io/serviceaccount/token"
    private val projectedToken = "/var/run/secrets/openbao/token"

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
    fun `refuses an OpenBao address with no http or https scheme, and names the variable`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "openbao:8200"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ADDRESS))
        assertEquals(true, failure.message!!.contains("http"))
    }

    @Test
    fun `refuses an OpenBao address that is not an address, and names the variable`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "http://[not-an-address"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ADDRESS))
    }

    @Test
    fun `refuses a plain http OpenBao address, and names the setting that chooses it`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            ProviderSettings.from(env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "http://openbao:8200"))
        }

        assertEquals(true, failure.message!!.contains(ProviderSettings.OPENBAO_ALLOW_HTTP))
    }

    @Test
    fun `accepts a plain http OpenBao address when the setting chooses it on purpose`() {
        val settings = ProviderSettings.from(
            env(projectedToken) + (ProviderSettings.OPENBAO_ADDRESS to "http://openbao:8200") +
                (ProviderSettings.OPENBAO_ALLOW_HTTP to "true"),
        )

        assertEquals("http://openbao:8200", settings.openBao!!.address.toString())
    }
}
