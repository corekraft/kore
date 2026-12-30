package dev.kore.agentruntime.identity

import dev.kore.agentruntime.config.AgentRuntimeConfiguration
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.support.DefaultListableBeanFactory
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySource
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.io.ClassPathResource

class GrantsIdentityConfigurationTest {
    private val configuration = AgentRuntimeConfiguration()

    private val realmTokenUrl = "https://keycloak.example/realms/platform/protocol/openid-connect/token"

    private val defaults: List<ConfigurationPropertySource> =
        ConfigurationPropertySources
            .from(YamlPropertySourceLoader().load("application", ClassPathResource("application.yaml")))
            .toList()

    private fun settings(vararg overrides: Pair<String, String>): AgentRuntimeSettings {
        val replacing = MapConfigurationPropertySource(overrides.toMap())
        return Binder(listOf(replacing) + defaults)
            .bind("agent-runtime", AgentRuntimeSettings::class.java)
            .get()
    }

    private fun signIns(signIn: GrantsSignIn?): ObjectProvider<GrantsSignIn> =
        DefaultListableBeanFactory()
            .apply { signIn?.let { registerSingleton("grantsSignIn", it) } }
            .getBeanProvider(GrantsSignIn::class.java)

    private fun caFile(): String = javaClass.getResource("/grants-test-ca.pem")!!.path

    @Test
    fun `without a base address there is no worker identity port, so a start works as today`() {
        assertNull(configuration.grantsWorkerIdentity(settings(), signIns(null)))

        assertNull(
            configuration.grantsWorkerIdentity(settings("agent-runtime.grants.base-url" to ""), signIns(null)),
        )
    }

    @Test
    fun `a client id makes the Grants sign-in bean, and no client id makes none`() {
        assertNull(configuration.grantsSignIn(settings()))

        assertNotNull(
            configuration.grantsSignIn(
                settings(
                    "agent-runtime.grants.client-id" to "made-up-grants-client",
                    "agent-runtime.grants.realm-token-url" to realmTokenUrl,
                    "agent-runtime.grants.ca-file" to caFile(),
                ),
            ),
        )
    }

    @Test
    fun `a client id with no realm token address stops the start, and names the realm setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            configuration.grantsSignIn(
                settings(
                    "agent-runtime.grants.client-id" to "made-up-grants-client",
                    "agent-runtime.grants.ca-file" to caFile(),
                ),
            )
        }
        val message = failure.message.orEmpty()

        assertTrue("agent-runtime.grants.realm-token-url" in message, message)
    }

    @Test
    fun `a base address with a sign-in and no CA file stops the start, and names the CA setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            configuration.grantsWorkerIdentity(
                settings("agent-runtime.grants.base-url" to "https://grants.example"),
                signIns(GrantsSignIn { TOKEN }),
            )
        }
        val message = failure.message.orEmpty()

        assertTrue("agent-runtime.grants.ca-file" in message, message)
    }

    @Test
    fun `a value with the environment name AGENTRUNTIME_GRANTS_BASEURL gives a worker identity port`() {
        val port =
            configuration.grantsWorkerIdentity(
                settings(
                    "agentruntime.grants.baseurl" to "https://grants.example",
                    "agent-runtime.grants.ca-file" to caFile(),
                ),
                signIns(null),
            )

        assertNotNull(port)
    }

    @Test
    fun `with no value set, the token file is the default path`() {
        assertEquals("/var/run/secrets/grants/token", settings().grants.tokenFile)
    }
}
