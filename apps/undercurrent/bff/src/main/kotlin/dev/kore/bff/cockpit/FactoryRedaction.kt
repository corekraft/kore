package dev.kore.bff.cockpit

internal val ownerNames = listOf("jun jose", "junners")
private val namedTokenShapes =
    listOf(
        Regex("""\bgh[opsur]_[A-Za-z0-9]{8,}"""),
        Regex("""\bAKIA[0-9A-Z]{16}\b"""),
        Regex("""\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+"""),
    )
private val longRunShape = Regex("""[A-Za-z0-9+/_=-]{32,}""")

internal fun leaksOwnerOrNamedToken(value: String): Boolean {
    val lower = value.lowercase()
    return ownerNames.any { lower.contains(it) } ||
        namedTokenShapes.any { it.containsMatchIn(value) }
}

internal fun leaksIdentity(value: String): Boolean =
    leaksOwnerOrNamedToken(value) || longRunShape.containsMatchIn(value)

internal fun Walk.ownerText(): Rule =
    shaped(TEXT_MAX, minLength = 1) { AT_SIGN !in it && !leaksIdentity(it) }

internal fun Walk.host(): Rule = shaped(TEXT_MAX) { slugShape.matches(it) && !leaksIdentity(it) }
