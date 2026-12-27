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
                log("The flag state file $stateFile, set by $SETTING, is missing. Every flag reads off. $PLATFORM_FIX On a local run only, write the file at its path. Then wait 30 seconds for the next read.")
                emptySet()
            } else {
                parseNamedOn(text)
            }
        } catch (failure: IOException) {
            log("The flag state file $stateFile, set by $SETTING, cannot be read: ${failure.message}. Every flag reads off. $PLATFORM_FIX On a local run only, make the file readable at its path. Then wait 30 seconds for the next read.")
            emptySet()
        }

    private fun parseNamedOn(text: String): Set<String> {
        val root: JsonNode =
            try {
                MAPPER.readTree(text)
            } catch (failure: JacksonException) {
                log("The flag state file $stateFile, set by $SETTING, is not correct JSON: ${failure.message}. Every flag reads off. $PLATFORM_FIX On a local run only, write one JSON object, such as {\"lanes-view\": true}, at its path. Then wait 30 seconds for the next read.")
                return emptySet()
            }
        if (!root.isObject) {
            log("The flag state file $stateFile, set by $SETTING, is not a JSON object of flag names to booleans. Every flag reads off. $PLATFORM_FIX On a local run only, write one JSON object, such as {\"lanes-view\": true}, at its path. Then wait 30 seconds for the next read.")
            return emptySet()
        }
        val on = linkedSetOf<String>()
        for ((name, state) in root.properties()) {
            if (!state.isBoolean) {
                log("The flag $name in $stateFile holds ${state.toString()}, which is not true or false. The flag reads off. $PLATFORM_FIX On a local run only, set it to true or false at its path. Then wait 30 seconds for the next read.")
            } else if (state.booleanValue()) {
                on += name
            }
        }
        return on
    }

    private companion object {
        const val SETTING = "lanes.flags.state-file"
        const val PLATFORM_FIX =
            "The state file of the app is `infra/environments/<env>/flags/lanes.json`. The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges. Do not write it by hand on a platform. Ask the decider to set or correct the flag there. When Lanes cannot read the file, check the `/etc/kore/flags` mount."
        val REREAD_EVERY: Duration = Duration.ofSeconds(30)
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
