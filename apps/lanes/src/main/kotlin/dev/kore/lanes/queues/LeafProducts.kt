package dev.kore.lanes.queues

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult

sealed interface LeafProduct {
    data class Labelled(val product: String) : LeafProduct

    object NoLabel : LeafProduct

    data class Unreadable(val code: String, val message: String) : LeafProduct
}

fun interface LeafProducts {
    fun productOf(leaf: Int): LeafProduct
}

class GitHubLeafProducts(private val port: GitHubPort) : LeafProducts {
    override fun productOf(leaf: Int): LeafProduct =
        when (val result = port.issue(leaf)) {
            is GitHubResult.Done -> {
                val product = result.value.labels
                    .firstOrNull { it.startsWith(PRODUCT_LABEL_PREFIX) }
                    ?.removePrefix(PRODUCT_LABEL_PREFIX)
                    ?.takeIf { it.isNotBlank() }
                if (product == null) LeafProduct.NoLabel else LeafProduct.Labelled(product)
            }
            is GitHubResult.Refused -> LeafProduct.Unreadable(result.code, result.message)
        }

    private companion object {
        const val PRODUCT_LABEL_PREFIX = "product-"
    }
}
