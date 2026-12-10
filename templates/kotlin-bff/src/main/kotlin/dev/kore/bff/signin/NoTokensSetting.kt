package dev.kore.bff.signin

object NoTokensSetting {
    const val VARIABLE = "GOLDEN_PATH_BFF_NO_TOKENS"

    fun enabled(lookup: (String) -> String?): Boolean =
        when (val value = lookup(VARIABLE)?.takeIf { it.isNotBlank() }) {
            null, "false" -> false
            "true" -> true
            else -> throw IllegalArgumentException(
                "$VARIABLE must be true or false, not \"$value\"; set it to true only to keep no OAuth2 token after sign-in",
            )
        }
}
