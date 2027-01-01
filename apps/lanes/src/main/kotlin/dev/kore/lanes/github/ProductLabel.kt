package dev.kore.lanes.github

private const val PRODUCT_LABEL_PREFIX = "product-"

fun productSlugOf(labels: List<String>): String? =
    labels
        .firstOrNull { it.startsWith(PRODUCT_LABEL_PREFIX) }
        ?.removePrefix(PRODUCT_LABEL_PREFIX)
        ?.lowercase()
        ?.takeIf { it.isNotBlank() && GitHubAdapter.SLUG.matches(it) }
