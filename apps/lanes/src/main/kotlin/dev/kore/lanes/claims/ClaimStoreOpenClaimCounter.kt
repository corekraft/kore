package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubAdapter
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.weights.OpenClaimCounter
import org.springframework.beans.factory.ObjectProvider

class ClaimStoreOpenClaimCounter(
    private val storeProvider: ObjectProvider<ClaimStore>,
    private val port: GitHubPort,
    private val flags: FlagSource,
) : OpenClaimCounter {
    override fun openClaimsByProduct(): GitHubResult<Map<String, Int>> {
        if (!isOn(CLAIMS_FLAG, flags)) return GitHubResult.Done(emptyMap())
        val store =
            storeProvider.getIfUnique()
                ?: return GitHubResult.Refused(
                    code = "no-durable-store",
                    message = "This Lanes install has no claim database",
                )
        val counts = mutableMapOf<String, Int>()
        for (claim in store.list(ClaimFilter(open = true)).filter { it.role == Role.WORKER }) {
            when (val product = productOf(claim.leaf)) {
                is GitHubResult.Done -> product.value?.let { counts[it] = (counts[it] ?: 0) + 1 }
                is GitHubResult.Refused -> return product
            }
        }
        return GitHubResult.Done(counts)
    }

    override fun openWorkerClaimCount(): GitHubResult<Int> {
        if (!isOn(CLAIMS_FLAG, flags)) {
            return GitHubResult.Refused(
                code = "not-enabled",
                message = "Lanes could not count the open worker claims because the flag lanes-claims is off.",
            )
        }
        val store =
            storeProvider.getIfUnique()
                ?: return GitHubResult.Refused(
                    code = "no-durable-store",
                    message = "This Lanes install has no claim database",
                )
        return GitHubResult.Done(store.list(ClaimFilter(open = true)).count { it.role == Role.WORKER })
    }

    private fun productOf(leaf: Int): GitHubResult<String?> {
        val issue = when (val result = port.issue(leaf)) {
            is GitHubResult.Done -> result.value
            is GitHubResult.Refused -> return result
        }
        val product =
            issue.labels
                .firstOrNull { it.startsWith(PRODUCT_LABEL_PREFIX) }
                ?.removePrefix(PRODUCT_LABEL_PREFIX)
                ?.lowercase()
                ?.takeIf { it.isNotBlank() && GitHubAdapter.SLUG.matches(it) }
        return GitHubResult.Done(product)
    }

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val PRODUCT_LABEL_PREFIX = "product-"
    }
}
