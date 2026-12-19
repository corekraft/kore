package dev.kore.grants

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner

class ExpirySchedulerGateTest {
    private val runner = ApplicationContextRunner().withUserConfiguration(GrantsConfig::class.java)

    @Test
    fun `the expiry scheduler bean is absent when the expiry property is not set`() {
        runner.run { context ->
            assertFalse(context.containsBean("expiryScheduler"))
        }
    }

    @Test
    fun `the expiry scheduler bean is present when the expiry property is set to true`() {
        runner.withPropertyValues("grants.expiry.enabled=true").run { context ->
            assertTrue(context.containsBean("expiryScheduler"))
        }
    }
}
