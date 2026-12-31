package dev.kore.grants.approvers

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner

class ApproversConfigTest {
    private val runner = ApplicationContextRunner().withUserConfiguration(ApproversConfig::class.java)

    @Test
    fun `the persons and the clients of a provider bind from its approvers setting as lists`() {
        runner.withPropertyValues(
            "grants.providers.provider-a.approvers.persons=reviewer-b,reviewer-c",
            "grants.providers.provider-a.approvers.clients=grant-desk",
        ).run { context ->
            val approvers = context.getBean(Approvers::class.java)

            assertTrue(approvers.isPersonApprover("provider-a", "reviewer-c"))
            assertTrue(approvers.isClientApprover("provider-a", "grant-desk"))
        }
    }

    @Test
    fun `a provider with no approvers setting has no approver`() {
        runner.run { context ->
            val approvers = context.getBean(Approvers::class.java)

            assertFalse(approvers.isPersonApprover("provider-a", "reviewer-b"))
            assertFalse(approvers.isClientApprover("provider-a", "grant-desk"))
        }
    }
}
