package dev.kore.agentruntime.identity

import dev.kore.agentruntime.config.GRANTS_FLAG
import dev.kore.agentruntime.config.GrantsIdentityConfiguration
import dev.kore.agentruntime.flags.FlagSource
import java.util.function.Supplier
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner

class GrantsIdentityConfigurationTest {
    private fun runner(grantsOn: Boolean) = ApplicationContextRunner()
        .withUserConfiguration(GrantsIdentityConfiguration::class.java)
        .withBean(FlagSource::class.java, Supplier { FlagSource { flag, _ -> flag == GRANTS_FLAG && grantsOn } })

    private fun rootMessage(failure: Throwable?): String = generateSequence(failure) { it.cause }.last().message.orEmpty()

    @Test
    fun `without a base address there is no worker identity port, so a start works as today`() {
        runner(grantsOn = true).run { context -> assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable) }

        runner(grantsOn = true).withPropertyValues("agent-runtime.grants.base-url=").run { context ->
            assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable)
        }
    }

    @Test
    fun `with the flag off, a base address gives no worker identity port and reads no CA file`() {
        runner(grantsOn = false).withPropertyValues("agent-runtime.grants.base-url=https://grants.example")
            .withBean(GrantsSignIn::class.java, Supplier { GrantsSignIn { TOKEN } })
            .run { context ->
                assertNull(context.startupFailure)
                assertNull(context.getBeanProvider(WorkerIdentityPort::class.java).ifAvailable)
            }
    }

    @Test
    fun `with the flag on, a base address with a sign-in and no CA file stops the start, and names the CA setting`() {
        runner(grantsOn = true).withPropertyValues("agent-runtime.grants.base-url=https://grants.example")
            .withBean(GrantsSignIn::class.java, Supplier { GrantsSignIn { TOKEN } })
            .run { context ->
                assertNotNull(context.startupFailure)
                val message = rootMessage(context.startupFailure)

                assertTrue("agent-runtime.grants.ca-file" in message, message)
            }
    }
}
