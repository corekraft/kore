package dev.kore.credentialprovider

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.nio.file.Path

class ProviderSettingsTest {
    private val defaultServiceAccountToken = "/var/run/secrets/kubernetes.io/serviceaccount/token"
    private val projectedToken = "/var/run/secrets/openbao/token"

    private fun env(openBaoToken: String?): Map<String, String> = buildMap {
        put(ProviderSettings.ENABLED, "true")
        put(ProviderSettings.TLS_BUNDLE, "/run/servicedns/credential-bundle.pem")
        put(ProviderSettings.CLIENT_CA, "/run/podidentity/trust-bundle.pem")
        put(ProviderSettings.ATESPACE, "ate-demo-sandbox")
        put(ProviderSettings.GRANTS_URL, "http://credential-grants.kore-credential-provider.svc:8080")
        put(ProviderSettings.OPENBAO_ADDRESS, "http://openbao.kore-credential-provider.svc:8200")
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
}
