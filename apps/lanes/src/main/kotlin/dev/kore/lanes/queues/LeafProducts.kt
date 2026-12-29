package dev.kore.lanes.queues

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult

fun interface LeafProducts {
    fun productOf(leaf: Int): String?
}

class GitHubLeafProducts(private val port: GitHubPort) : LeafProducts {
    override fun productOf(leaf: Int): String? =
        when (val result = port.issue(leaf)) {
            is GitHubResult.Done ->
                result.value.labels
                    .firstOrNull { it.startsWith(PRODUCT_LABEL_PREFIX) }
                    ?.removePrefix(PRODUCT_LABEL_PREFIX)
                    ?.takeIf { it.isNotBlank() }
            is GitHubResult.Refused -> null
        }

    private companion object {
        const val PRODUCT_LABEL_PREFIX = "product-"
    }
}
