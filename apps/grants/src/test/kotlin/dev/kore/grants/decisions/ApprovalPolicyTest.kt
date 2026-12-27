package dev.kore.grants.decisions

import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class ApprovalPolicyTest {
    @Test
    fun `a service policy wins`() {
        assertEquals(Policy.REFUSE, effective(Policy.REFUSE, Policy.APPROVE))
    }

    @Test
    fun `the organization default applies with no service policy`() {
        assertEquals(Policy.APPROVE, effective(null, Policy.APPROVE))
    }

    @Test
    fun `no policy gives review`() {
        assertEquals(Policy.REVIEW, effective(null, null))
    }

    @Test
    fun `approve gives granted`() {
        assertEquals(Outcome.GRANTED, outcome(Policy.APPROVE))
    }

    @Test
    fun `review gives waiting`() {
        assertEquals(Outcome.WAITING, outcome(Policy.REVIEW))
    }

    @Test
    fun `refuse gives refused`() {
        assertEquals(Outcome.REFUSED, outcome(Policy.REFUSE))
    }

    @Test
    fun `the code refuses a decider equal to the caller`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            requireDecider("provider-a", "provider-a")
        }
        assertEquals(
            "Only the provider decides this request. Ask the provider to decide it.",
            error.message,
        )
    }

    @Test
    fun `a decider that differs from the caller passes`() {
        assertDoesNotThrow { requireDecider("provider-a", "provider-b") }
    }

    @Test
    fun `the store returns what it holds`() {
        val store: PolicyStore = InMemoryPolicyStore()
        store.put("provider-a", "billing", Policy.APPROVE)
        assertEquals(Policy.APPROVE, store.find("provider-a", "billing"))
    }

    @Test
    fun `the store returns null for an unknown pair`() {
        val store: PolicyStore = InMemoryPolicyStore()
        store.put("provider-a", "billing", Policy.APPROVE)
        assertNull(store.find("provider-a", "mail"))
        assertNull(store.find("provider-b", "billing"))
    }
}
