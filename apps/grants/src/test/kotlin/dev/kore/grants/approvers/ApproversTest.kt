package dev.kore.grants.approvers

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ApproversTest {
    private val approvers =
        Approvers(
            mapOf(
                "provider-a" to ProviderApprovers(persons = setOf("reviewer-b"), clients = setOf("grant-desk")),
            ),
        )

    @Test
    fun `a person on the persons list approves the provider`() {
        assertTrue(approvers.isPersonApprover("provider-a", "reviewer-b"))
    }

    @Test
    fun `a person who is not on the persons list does not approve the provider`() {
        assertFalse(approvers.isPersonApprover("provider-a", "reviewer-c"))
    }

    @Test
    fun `a client on the clients list approves the provider`() {
        assertTrue(approvers.isClientApprover("provider-a", "grant-desk"))
    }

    @Test
    fun `a client that is not on the clients list does not approve the provider`() {
        assertFalse(approvers.isClientApprover("provider-a", "agent-7"))
    }

    @Test
    fun `a provider with no approver list has no approver`() {
        assertFalse(approvers.isPersonApprover("provider-z", "reviewer-b"))
        assertFalse(approvers.isClientApprover("provider-z", "grant-desk"))
    }
}
