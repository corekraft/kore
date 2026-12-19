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

interface PolicyStore {
    fun put(provider: String, service: String, policy: Policy)

    fun find(provider: String, service: String): Policy?
}

class InMemoryPolicyStore : PolicyStore {
    private val policies = mutableMapOf<Pair<String, String>, Policy>()

    override fun put(provider: String, service: String, policy: Policy) {
        policies[provider to service] = policy
    }

    override fun find(provider: String, service: String): Policy? = policies[provider to service]
}
