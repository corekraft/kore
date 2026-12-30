package dev.kore.agentruntime.identity

import dev.kore.agentruntime.config.GrantsIdentityConfiguration
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner

class GrantsIdentityConfigurationTest {
    private val runner = ApplicationContextRunner().withUserConfiguration(GrantsIdentityConfiguration::class.java)

    private fun rootMessage(failure: Throwable?): String = generateSequence(failure) { it.cause }.last().message.orEmpty()

    private fun caFile(): String = javaClass.getResource("/grants-test-ca.pem")!!.path

    @Test
    fun `without a base address there is no worker identity port, so a start works as today`() {
        runner.run { context -> assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable) }

        runner.withPropertyValues("agent-runtime.grants.base-url=").run { context ->
            assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable)
        }
    }

    @Test
    fun `a client id makes the Grants sign-in bean, and no client id makes none`() {
        runner.run { context -> assertNull(context.getBeanProvider(GrantsSignIn::class.java).ifAvailable) }

        runner.withPropertyValues(
            "agent-runtime.grants.client-id=made-up-grants-client",
            "agent-runtime.grants.realm-token-url=https://keycloak.example/realms/platform/protocol/openid-connect/token",
            "agent-runtime.grants.ca-file=${caFile()}",
        ).run { context ->
            assertNotNull(context.getBean(GrantsSignIn::class.java))
        }
    }

    @Test
    fun `a client id with no realm token address stops the start, and names the realm setting`() {
        runner.withPropertyValues(
            "agent-runtime.grants.client-id=made-up-grants-client",
            "agent-runtime.grants.ca-file=${caFile()}",
        ).run { context ->
            assertNotNull(context.startupFailure)
            val message = rootMessage(context.startupFailure)

            assertTrue("agent-runtime.grants.realm-token-url" in message, message)
        }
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
}
