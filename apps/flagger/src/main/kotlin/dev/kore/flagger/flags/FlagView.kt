package dev.kore.flagger.flags

fun FlagState.view(): Map<String, Any?> =
    linkedMapOf(
        "app" to app,
        "flag" to flag,
        "kind" to kind,
        "source" to source,
        "stage" to stage,
        "revision" to revision,
        "digest" to digest,
        "owner" to owner,
        "safety_pattern" to safetyPattern,
        "expires_on" to expiresOn.toString(),
    )
