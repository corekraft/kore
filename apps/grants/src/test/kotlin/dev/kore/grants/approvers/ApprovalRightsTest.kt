package dev.kore.grants.approvers

import dev.kore.grants.caller.Caller
import dev.kore.grants.caller.CallerKind
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ApprovalRightsTest {
    private val rights =
        ApprovalRights(
            Approvers(
                mapOf(
                    "provider-a" to ProviderApprovers(persons = setOf("reviewer-b"), clients = setOf("grant-desk")),
                ),
            ),
        )
    private val reviewer = Caller(id = "reviewer-b", kind = CallerKind.PERSON, suborg = null)
    private val desk = Caller(id = "grant-desk", kind = CallerKind.WORKLOAD, suborg = "acme")
    private val agent = Caller(id = "agent-7", kind = CallerKind.WORKLOAD, suborg = "acme")

    @Test
    fun `a person approver may decide a request of another caller`() {
        assertTrue(rights.mayDecide(reviewer, "provider-a", requester = "agent-7"))
    }

    @Test
    fun `a client approver may decide a request of another caller`() {
        assertTrue(rights.mayDecide(desk, "provider-a", requester = "agent-7"))
    }

    @Test
    fun `an approver may not decide a request that it made itself`() {
        assertFalse(rights.mayDecide(desk, "provider-a", requester = "grant-desk"))
    }

    @Test
    fun `a caller that approves no provider may not decide`() {
        assertFalse(rights.mayDecide(agent, "provider-a", requester = "reviewer-b"))
    }

    @Test
    fun `an approver may revoke a grant of another caller`() {
        assertTrue(rights.mayRevoke(reviewer, "provider-a", grantCaller = "agent-7"))
    }

    @Test
    fun `the requester may revoke its own grant`() {
        assertTrue(rights.mayRevoke(agent, "provider-a", grantCaller = "agent-7"))
    }

    @Test
    fun `a caller that is neither approver nor requester may not revoke`() {
        assertFalse(rights.mayRevoke(agent, "provider-a", grantCaller = "agent-8"))
    }

    @Test
    fun `a client approver may read the policy of its provider`() {
        assertTrue(rights.mayReadPolicy(desk, "provider-a"))
    }

    @Test
    fun `a caller that approves no provider may not read its policy`() {
        assertFalse(rights.mayReadPolicy(agent, "provider-a"))
    }

    @Test
    fun `an approver may read a grant request of another caller`() {
        assertTrue(rights.mayRead(desk, "provider-a", requester = "agent-7"))
    }

    @Test
    fun `the requester may read its own grant request`() {
        assertTrue(rights.mayRead(agent, "provider-a", requester = "agent-7"))
    }

    @Test
    fun `a caller that is neither approver nor requester may not read a grant request`() {
        assertFalse(rights.mayRead(agent, "provider-a", requester = "agent-8"))
    }

    @Test
    fun `only the requester may remove a grant request`() {
        assertTrue(rights.mayRemove(agent, requester = "agent-7"))
    }

    @Test
    fun `an approver that is not the requester may not remove a grant request`() {
        assertFalse(rights.mayRemove(reviewer, requester = "agent-7"))
    }

    @Test
    fun `a person approver may set the policy of its provider`() {
        assertTrue(rights.mayPutPolicy(reviewer, "provider-a"))
    }

    @Test
    fun `a client approver may not set the policy of its provider`() {
        assertFalse(rights.mayPutPolicy(desk, "provider-a"))
    }
}
