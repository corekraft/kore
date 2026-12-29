package dev.kore.grants.decisions

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class PolicyStoreContract {
    protected abstract fun newStore(): PolicyStore

    @Test
    fun `a put policy is found with its decision at version one`() {
        val store = newStore()

        store.put("provider-a", "billing", Policy.APPROVE)

        assertThat(store.stored("provider-a", "billing")).isEqualTo(StoredPolicy(Policy.APPROVE, 1))
        assertThat(store.find("provider-a", "billing")).isEqualTo(Policy.APPROVE)
    }

    @Test
    fun `a second put counts one more version and keeps the new decision`() {
        val store = newStore()
        store.put("provider-a", "billing", Policy.APPROVE)

        store.put("provider-a", "billing", Policy.REFUSE)

        assertThat(store.stored("provider-a", "billing")).isEqualTo(StoredPolicy(Policy.REFUSE, 2))
    }

    @Test
    fun `a conditional write with the current version wins and counts one more version`() {
        val store = newStore()
        store.put("provider-a", "billing", Policy.REVIEW)

        val written = store.putIfVersion("provider-a", "billing", Policy.APPROVE, expectedVersion = 1)

        assertThat(written).isEqualTo(StoredPolicy(Policy.APPROVE, 2))
        assertThat(store.stored("provider-a", "billing")).isEqualTo(StoredPolicy(Policy.APPROVE, 2))
    }

    @Test
    fun `a conditional write with a stale version changes nothing and returns null`() {
        val store = newStore()
        store.put("provider-a", "billing", Policy.REVIEW)
        store.put("provider-a", "billing", Policy.REVIEW)

        val written = store.putIfVersion("provider-a", "billing", Policy.APPROVE, expectedVersion = 1)

        assertThat(written).isNull()
        assertThat(store.stored("provider-a", "billing")).isEqualTo(StoredPolicy(Policy.REVIEW, 2))
    }

    @Test
    fun `a conditional write with version zero creates the policy only when none exists`() {
        val store = newStore()

        val created = store.putIfVersion("provider-a", "billing", Policy.APPROVE, NO_POLICY_VERSION)
        val createdAgain = store.putIfVersion("provider-a", "billing", Policy.REFUSE, NO_POLICY_VERSION)

        assertThat(created).isEqualTo(StoredPolicy(Policy.APPROVE, 1))
        assertThat(createdAgain).isNull()
        assertThat(store.find("provider-a", "billing")).isEqualTo(Policy.APPROVE)
    }

    @Test
    fun `a conditional write at a version other than zero changes nothing when no policy exists`() {
        val store = newStore()

        val written = store.putIfVersion("provider-a", "billing", Policy.APPROVE, expectedVersion = 1)

        assertThat(written).isNull()
        assertThat(store.stored("provider-a", "billing")).isNull()
    }

    @Test
    fun `each provider and service pair holds its own policy`() {
        val store = newStore()
        store.put("provider-a", "billing", Policy.APPROVE)
        store.put("provider-a", "*", Policy.REFUSE)
        store.put("provider-b", "billing", Policy.REVIEW)

        assertThat(store.find("provider-a", "billing")).isEqualTo(Policy.APPROVE)
        assertThat(store.find("provider-a", "*")).isEqualTo(Policy.REFUSE)
        assertThat(store.find("provider-b", "billing")).isEqualTo(Policy.REVIEW)
    }

    @Test
    fun `a pair with no policy has none`() {
        val store = newStore()
        store.put("provider-a", "billing", Policy.APPROVE)

        assertThat(store.stored("provider-a", "mail")).isNull()
        assertThat(store.find("provider-b", "billing")).isNull()
    }
}
