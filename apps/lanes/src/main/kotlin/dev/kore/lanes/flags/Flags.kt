package dev.kore.lanes.flags

import org.slf4j.LoggerFactory

typealias FlagSource = (flagName: String) -> Boolean

private val log = LoggerFactory.getLogger("dev.kore.lanes.flags")

private val bundled: FlagManifest by lazy { FlagManifest.bundled() }

fun isOn(flagName: String, source: FlagSource = { bundled.defaultState(it) }): Boolean =
    try {
        bundled.declares(flagName) && source(flagName)
    } catch (failure: Exception) {
        log.warn("flag {} reads off because its state could not be read: {}", flagName, failure.message)
        false
    }
