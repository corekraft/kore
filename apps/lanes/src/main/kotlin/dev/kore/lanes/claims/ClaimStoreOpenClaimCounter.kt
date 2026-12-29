package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.weights.OpenClaimCounter
import org.springframework.beans.factory.ObjectProvider

class ClaimStoreOpenClaimCounter(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val port: GitHubPort,
    private val flags: FlagSource,
) : OpenClaimCounter {
    override fun openClaimsByProduct(): Map<String, Int> {
        if (!isOn(CLAIMS_FLAG, flags)) return emptyMap()
        val store = storeProvider.getIfUnique() ?: return emptyMap()
        return store.list(ClaimFilter(open = true))
            .filter { it.role == Role.WORKER }
            .mapNotNull { claim -> productOf(claim.leaf) }
            .groupingBy { it }
            .eachCount()
    }

    private fun productOf(leaf: Int): String? {
        val issue = when (val result = port.issue(leaf)) {
            is GitHubResult.Done -> result.value
            is GitHubResult.Refused -> return null
        }
        return issue.labels
            .firstOrNull { it.startsWith(PRODUCT_LABEL_PREFIX) }
            ?.removePrefix(PRODUCT_LABEL_PREFIX)
            ?.takeIf { it.isNotBlank() }
    }

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val PRODUCT_LABEL_PREFIX = "product-"
    }
}
