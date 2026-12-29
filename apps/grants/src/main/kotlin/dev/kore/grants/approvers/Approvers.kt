package dev.kore.grants.approvers

data class ProviderApprovers(
    val persons: Set<String> = emptySet(),
    val clients: Set<String> = emptySet(),
)

class Approvers(private val byProvider: Map<String, ProviderApprovers>) {
    fun isPersonApprover(provider: String, subject: String): Boolean =
        byProvider[provider]?.persons?.contains(subject) == true

    fun isClientApprover(provider: String, clientId: String): Boolean =
        byProvider[provider]?.clients?.contains(clientId) == true
}
