package dev.kore.agentruntime.result

import kotlin.math.ln

internal object RandomStrings {
    private val run = Regex("[A-Za-z0-9+/_=-]{32,}")
    private const val RANDOM_BITS = 4.3

    fun heldBy(change: FileChange): Boolean =
        change is WrittenFile &&
            run.findAll(String(change.content, Charsets.ISO_8859_1)).any { looksRandom(it.value) }

    private fun looksRandom(text: String): Boolean =
        text.any(Char::isLowerCase) && text.any(Char::isUpperCase) && text.any(Char::isDigit) &&
            bitsPerCharacter(text) >= RANDOM_BITS

    private fun bitsPerCharacter(text: String): Double =
        text.groupingBy { it }.eachCount().values.sumOf {
            val share = it.toDouble() / text.length
            -share * ln(share) / ln(2.0)
        }
}
