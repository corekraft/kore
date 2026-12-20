package dev.kore.grants.decisions

enum class Policy { APPROVE, REVIEW, REFUSE }

enum class Outcome { GRANTED, WAITING, REFUSED }

fun effective(service: Policy?, organizationDefault: Policy?): Policy =
    service ?: organizationDefault ?: Policy.REVIEW

fun outcome(policy: Policy): Outcome =
    when (policy) {
        Policy.APPROVE -> Outcome.GRANTED
        Policy.REVIEW -> Outcome.WAITING
        Policy.REFUSE -> Outcome.REFUSED
    }

fun requireDecider(caller: String, decidedBy: String) {
    require(caller != decidedBy) {
        "Only the provider decides this request. Ask the provider to decide it."
    }
}

const val NO_POLICY_VERSION = 0

data class StoredPolicy(val policy: Policy, val version: Int)

interface PolicyStore {
    fun put(provider: String, service: String, policy: Policy)

    fun find(provider: String, service: String): Policy?

    fun stored(provider: String, service: String): StoredPolicy?

    fun putIfVersion(provider: String, service: String, policy: Policy, expectedVersion: Int): StoredPolicy?
}

class InMemoryPolicyStore : PolicyStore {
    private val policies = mutableMapOf<Pair<String, String>, StoredPolicy>()

    override fun put(provider: String, service: String, policy: Policy) {
        synchronized(policies) { write(provider, service, policy) }
    }

    override fun find(provider: String, service: String): Policy? = stored(provider, service)?.policy

    override fun stored(provider: String, service: String): StoredPolicy? =
        synchronized(policies) { policies[provider to service] }

    override fun putIfVersion(
        provider: String,
        service: String,
        policy: Policy,
        expectedVersion: Int,
    ): StoredPolicy? =
        synchronized(policies) {
            val current = policies[provider to service]?.version ?: NO_POLICY_VERSION
            if (current == expectedVersion) write(provider, service, policy) else null
        }

    private fun write(provider: String, service: String, policy: Policy): StoredPolicy {
        val version = (policies[provider to service]?.version ?: NO_POLICY_VERSION) + 1
        return StoredPolicy(policy, version).also { policies[provider to service] = it }
    }
}
