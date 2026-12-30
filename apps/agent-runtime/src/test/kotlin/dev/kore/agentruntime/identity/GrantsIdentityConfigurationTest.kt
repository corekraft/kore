package dev.kore.agentruntime.identity

import dev.kore.agentruntime.config.AgentRuntimeConfiguration
import dev.kore.agentruntime.config.GrantsSignInCondition
import dev.kore.agentruntime.config.GrantsWorkerIdentityCondition
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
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
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.io.ClassPathResource

class GrantsIdentityConfigurationTest {
    private val configuration = AgentRuntimeConfiguration()

    private val workerIdentityProbe = ApplicationContextRunner().withUserConfiguration(WorkerIdentityProbe::class.java)

    private val signInProbe = ApplicationContextRunner().withUserConfiguration(SignInProbe::class.java)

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

    private fun realmCaFile(): String = javaClass.getResource("/made-up-realm-ca.pem")!!.path

    @Test
    fun `without a base address the worker identity condition does not match, and with one it does`() {
        workerIdentityProbe.run { assertFalse(it.containsBean("probe")) }
        workerIdentityProbe.withPropertyValues("agent-runtime.grants.base-url=").run {
            assertFalse(it.containsBean("probe"))
        }
        workerIdentityProbe.withPropertyValues("agent-runtime.grants.base-url=https://grants.example").run {
            assertTrue(it.containsBean("probe"))
        }
        workerIdentityProbe.withPropertyValues("agentruntime.grants.baseurl=https://grants.example").run {
            assertTrue(it.containsBean("probe"))
        }
    }

    @Test
    fun `the Grants sign-in condition matches only with a client id`() {
        signInProbe.run { assertFalse(it.containsBean("probe")) }
        signInProbe.withPropertyValues("agent-runtime.grants.client-id=").run {
            assertFalse(it.containsBean("probe"))
        }
        signInProbe.withPropertyValues("agent-runtime.grants.client-id=made-up-grants-client").run {
            assertTrue(it.containsBean("probe"))
        }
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
    fun `a client id without a realm CA file refuses to start, and names the realm CA setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            configuration.grantsSignIn(
                settings(
                    "agent-runtime.grants.client-id" to "made-up-grants-client",
                    "agent-runtime.grants.realm-token-url" to "https://realm.example/token",
                    "agent-runtime.grants.ca-file" to caFile(),
                ),
            )
        }
        val message = failure.message.orEmpty()

        assertTrue("agent-runtime.grants.realm-ca-file" in message, message)
    }

    @Test
    fun `a client id with a realm CA file starts the sign-in with no Grants CA file`() {
        val signIn =
            configuration.grantsSignIn(
                settings(
                    "agent-runtime.grants.client-id" to "made-up-grants-client",
                    "agent-runtime.grants.realm-token-url" to "https://realm.example/token",
                    "agent-runtime.grants.realm-ca-file" to realmCaFile(),
                ),
            )

        assertNotNull(signIn)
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

    @Configuration(proxyBeanMethods = false)
    class WorkerIdentityProbe {
        @Bean
        @Conditional(GrantsWorkerIdentityCondition::class)
        fun probe(): String = "worker identity"
    }

    @Configuration(proxyBeanMethods = false)
    class SignInProbe {
        @Bean
        @Conditional(GrantsSignInCondition::class)
        fun probe(): String = "sign-in"
    }
}
