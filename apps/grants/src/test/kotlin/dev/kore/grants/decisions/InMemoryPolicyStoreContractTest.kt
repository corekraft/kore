package dev.kore.grants.decisions

class InMemoryPolicyStoreContractTest : PolicyStoreContract() {
    override fun newStore(): PolicyStore = InMemoryPolicyStore()
}
