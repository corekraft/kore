package dev.kore.lanes.redaction

private val tokenShapes =
    listOf(
        Regex("gh[pousr]_[A-Za-z0-9]{20,}"),
        Regex("AKIA[0-9A-Z]{16}"),
        Regex("eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}"),
        Regex("github_pat_\\S{20,}"),
        Regex("Bearer \\S{20,}"),
        Regex("[0-9a-fA-F]{32,}"),
    )

private val privatePathPrefixes = listOf("/home/", "/Users/", "~/")

fun refusal(text: String): String? =
    when {
        tokenShapes.any { it.containsMatchIn(text) } -> "token-shape"
        privatePathPrefixes.any { text.contains(it) } -> "private-path"
        else -> null
    }
