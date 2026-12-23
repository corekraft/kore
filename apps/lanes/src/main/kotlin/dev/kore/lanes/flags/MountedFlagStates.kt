package dev.kore.lanes.flags

import tools.jackson.databind.json.JsonMapper
import java.io.IOException
import java.time.Duration
import java.time.Instant

class MountedFlagStates(
    private val manifest: FlagManifest,
    private val now: () -> Instant,
    private val readStateFile: () -> String?,
) {
    private var namedOn: Set<String>? = null
    private var readAt: Instant? = null

    @Synchronized
    fun isOn(flagName: String): Boolean {
        if (!manifest.declares(flagName)) return false
        val named = currentNamedOn() ?: return manifest.defaultState(flagName)
        return flagName in named
    }

    private fun currentNamedOn(): Set<String>? {
        val current = now()
        val last = readAt
        if (last == null || Duration.between(last, current) >= REREAD_EVERY) {
            namedOn = readNamedOn()
            readAt = current
        }
        return namedOn
    }

    private fun readNamedOn(): Set<String>? =
        try {
            readStateFile()?.let { parseNamedOn(it) }
        } catch (failure: IOException) {
            emptySet()
        }

    private fun parseNamedOn(text: String): Set<String> {
        val root = runCatching { MAPPER.readTree(text) }.getOrNull()
        if (root == null || !root.isObject) return emptySet()
        return root
            .properties()
            .filter { (_, state) -> state.isBoolean && state.booleanValue() }
            .map { it.key }
            .toSet()
    }

    private companion object {
        val REREAD_EVERY: Duration = Duration.ofSeconds(30)
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
