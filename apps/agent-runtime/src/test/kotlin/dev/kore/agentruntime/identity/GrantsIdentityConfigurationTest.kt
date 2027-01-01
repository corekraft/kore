package dev.kore.agentruntime.identity

import dev.kore.agentruntime.config.GrantsIdentityConfiguration
import dev.kore.agentruntime.config.GrantsSignInCondition
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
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
    private val configuration = GrantsIdentityConfiguration()

    private val runner = ApplicationContextRunner().withUserConfiguration(GrantsIdentityConfiguration::class.java)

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

    private fun caFile(): String = javaClass.getResource("/grants-test-ca.pem")!!.path

    private fun realmCaFile(): String = javaClass.getResource("/made-up-realm-ca.pem")!!.path

    private fun rootMessage(failure: Throwable?): String = generateSequence(failure) { it.cause }.last().message.orEmpty()

    @Test
    fun `without a base address there is no worker identity port, so a start works as today`() {
        runner.run { context -> assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable) }

        runner.withPropertyValues("agent-runtime.grants.base-url=").run { context ->
            assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable)
        }
    }

    @Test
    fun `without a client id there is no sign-in bean`() {
        runner.run { context -> assertNull(context.getBeanProvider(GrantsSignIn::class.java).ifAvailable) }
    }

    @Test
    fun `a base address with no client id stops the start, and names the client id setting`() {
        runner
            .withPropertyValues(
                "agent-runtime.grants.base-url=https://grants.example",
                "agent-runtime.grants.ca-file=${caFile()}",
                "agent-runtime.grants.suborg=acme",
            ).run { context ->
                assertNotNull(context.startupFailure)
                val message = rootMessage(context.startupFailure)

                assertTrue("agent-runtime.grants.client-id" in message, message)
            }
    }

    @Test
    fun `a base address with no suborg stops the start, and names the suborg setting and why`() {
        runner
            .withPropertyValues(
                "agent-runtime.grants.base-url=https://grants.example",
                "agent-runtime.grants.ca-file=${caFile()}",
                "agent-runtime.grants.client-id=made-up-grants-client",
                "agent-runtime.grants.realm-token-url=https://realm.example/token",
                "agent-runtime.grants.realm-ca-file=${realmCaFile()}",
            ).withBean(
                AgentRuntimeSettings::class.java,
                Supplier {
                    settings(
                        "agent-runtime.grants.client-id" to "made-up-grants-client",
                        "agent-runtime.grants.realm-token-url" to "https://realm.example/token",
                        "agent-runtime.grants.realm-ca-file" to realmCaFile(),
                    )
                },
            ).run { context ->
                assertNotNull(context.startupFailure)
                val message = rootMessage(context.startupFailure)

                assertTrue("agent-runtime.grants.suborg" in message, message)
                assertTrue("any suborg" in message, message)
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
    fun `a client id with the realm token address and realm CA file gives a ServiceAccountGrantsSignIn bean`() {
        val values = arrayOf(
            "agent-runtime.grants.client-id=made-up-grants-client",
            "agent-runtime.grants.realm-token-url=https://realm.example/token",
            "agent-runtime.grants.realm-ca-file=${realmCaFile()}",
        )
        val pairs = arrayOf(
            "agent-runtime.grants.client-id" to "made-up-grants-client",
            "agent-runtime.grants.realm-token-url" to "https://realm.example/token",
            "agent-runtime.grants.realm-ca-file" to realmCaFile(),
        )
        runner
            .withPropertyValues(*values)
            .withBean(AgentRuntimeSettings::class.java, Supplier { settings(*pairs) })
            .run { context ->
                assertNull(context.startupFailure)
                assertTrue(context.getBean(GrantsSignIn::class.java) is ServiceAccountGrantsSignIn)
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
    fun `an http realm token address stops the start, and names the realm setting and the https rule`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            configuration.grantsSignIn(
                settings(
                    "agent-runtime.grants.client-id" to "made-up-grants-client",
                    "agent-runtime.grants.realm-token-url" to "http://realm.example/token",
                    "agent-runtime.grants.realm-ca-file" to realmCaFile(),
                ),
            )
        }
        val message = failure.message.orEmpty()

        assertTrue("agent-runtime.grants.realm-token-url is http://realm.example/token" in message, message)
        assertTrue("an https address of the realm" in message, message)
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
    fun `a realm CA file that is not a PEM names the realm CA setting, the path and the fix`() {
        val file = Files.createTempFile("realm-ca", ".pem")
        try {
            Files.writeString(file, "not a pem")
            val failure = assertThrows(IllegalStateException::class.java) {
                configuration.grantsSignIn(
                    settings(
                        "agent-runtime.grants.client-id" to "made-up-grants-client",
                        "agent-runtime.grants.realm-token-url" to "https://realm.example/token",
                        "agent-runtime.grants.realm-ca-file" to file.toString(),
                    ),
                )
            }
            val message = failure.message.orEmpty()

            assertTrue("agent-runtime.grants.realm-ca-file" in message, message)
            assertTrue(file.toString() in message, message)
            assertTrue("Mount the PEM file there." in message, message)
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    fun `with no value set, the token file is the default path`() {
        assertEquals("/var/run/secrets/grants/token", settings().grants.tokenFile)
    }

    @Test
    fun `a base address with a sign-in and no CA file stops the start, and names the CA setting`() {
        runner.withPropertyValues("agent-runtime.grants.base-url=https://grants.example")
            .withBean(GrantsSignIn::class.java, Supplier { GrantsSignIn { TOKEN } })
            .run { context ->
                assertNotNull(context.startupFailure)
                val message = rootMessage(context.startupFailure)

                assertTrue("agent-runtime.grants.ca-file" in message, message)
            }
    }

    @Configuration(proxyBeanMethods = false)
    class SignInProbe {
        @Bean
        @Conditional(GrantsSignInCondition::class)
        fun probe(): String = "sign-in"
    }
}
