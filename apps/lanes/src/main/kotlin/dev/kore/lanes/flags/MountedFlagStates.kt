package dev.kore.lanes.flags

import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.IOException
import java.time.Duration
import java.time.Instant

class MountedFlagStates(
    private val manifest: FlagManifest,
    private val stateFile: String,
    private val now: () -> Instant,
    private val readStateFile: () -> String?,
    private val log: (String) -> Unit,
) {
    private var namedOn: Set<String> = emptySet()
    private var readAt: Instant? = null

    @Synchronized
    fun isOn(flagName: String): Boolean = manifest.declares(flagName) && flagName in currentNamedOn()

    private fun currentNamedOn(): Set<String> {
        val current = now()
        val last = readAt
        if (last == null || Duration.between(last, current) >= REREAD_EVERY) {
            namedOn = readNamedOn()
            readAt = current
        }
        return namedOn
    }

    private fun readNamedOn(): Set<String> =
        try {
            val text = readStateFile()
            if (text == null) {
                log("The flag state file $stateFile, set by $SETTING, is missing. Every flag reads off. Write the file at its path, then wait 30 seconds for the next read.")
                emptySet()
            } else {
                parseNamedOn(text)
            }
        } catch (failure: IOException) {
            log("The flag state file $stateFile, set by $SETTING, cannot be read: ${failure.message}. Every flag reads off. Make the file readable at its path, then wait 30 seconds for the next read.")
            emptySet()
        }

    private fun parseNamedOn(text: String): Set<String> {
        val root: JsonNode =
            try {
                MAPPER.readTree(text)
            } catch (failure: JacksonException) {
                log("The flag state file $stateFile, set by $SETTING, is not correct JSON: ${failure.message}. Every flag reads off. Write one JSON object, such as {\"lanes-view\": true}, then wait 30 seconds for the next read.")
                return emptySet()
            }
        if (!root.isObject) {
            log("The flag state file $stateFile, set by $SETTING, is not a JSON object of flag names to booleans. Every flag reads off. Write one JSON object, such as {\"lanes-view\": true}, then wait 30 seconds for the next read.")
            return emptySet()
        }
        val on = linkedSetOf<String>()
        for ((name, state) in root.properties()) {
            if (!state.isBoolean) {
                log("The flag $name in $stateFile holds ${state.toString()}, which is not true or false. The flag reads off. Set it to true or false, then wait 30 seconds for the next read.")
            } else if (state.booleanValue()) {
                on += name
            }
        }
        return on
    }

    private companion object {
        const val SETTING = "lanes.flags.state-file"
        val REREAD_EVERY: Duration = Duration.ofSeconds(30)
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
