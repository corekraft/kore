package dev.kore.lanes.flags

typealias FlagSource = (flagName: String) -> Boolean

private val bundled: FlagManifest by lazy { FlagManifest.bundled() }

fun isOn(flagName: String, source: FlagSource = { bundled.defaultState(it) }): Boolean =
    try {
        bundled.declares(flagName) && source(flagName)
    } catch (failure: Exception) {
        false
    }
