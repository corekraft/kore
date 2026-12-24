package dev.kore.lanes.flags

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.io.IOException
import java.time.Instant

class MountedFlagStatesTest {
    private val manifest =
        FlagManifest.parse(
            """
            {"flags": [
              {"name": "lanes-view", "default": false, "owner": "lanes-lead", "safetyPattern": "feature-flagged", "expiry": "2027-06-30", "rollout": {}},
              {"name": "lanes-digest", "default": true, "owner": "lanes-lead", "safetyPattern": "feature-flagged", "expiry": "2027-06-30", "rollout": {}}
            ]}
            """.trimIndent(),
        )
    private var now: Instant = Instant.parse("2026-12-23T09:00:00Z")
    private var read: () -> String? = { null }
    private val logLines = mutableListOf<String>()

    private companion object {
        const val STATE_FILE = "/etc/kore/flags/flags.json"
    }

    private fun states() = MountedFlagStates(manifest, STATE_FILE, now = { now }, readStateFile = { read() }, log = { logLines += it })

    @Test
    fun `logs the cause and the fix when the state file cannot be read`() {
        read = { throw IOException("Permission denied") }

        states().isOn("lanes-view")

        assertThat(logLines.single()).contains(
            "lanes.flags.state-file",
            "Permission denied",
            "`infra/environments/<env>/flags/lanes.json`",
            "The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges.",
            "Do not write it by hand on a platform.",
            "Ask the decider to set or correct the flag there.",
            "`/etc/kore/flags`",
            "On a local run only, make the file readable at its path.",
            "Then wait 30 seconds for the next read.",
        )
    }

    @Test
    fun `logs the fix when the state file is not a JSON object`() {
        read = { "[true]" }

        states().isOn("lanes-view")

        assertThat(logLines.single()).contains(
            "lanes.flags.state-file",
            "JSON object",
            "`infra/environments/<env>/flags/lanes.json`",
            "The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges.",
            "Do not write it by hand on a platform.",
            "Ask the decider to set or correct the flag there.",
            "`/etc/kore/flags`",
            "On a local run only, write one JSON object, such as {\"lanes-view\": true}, at its path.",
            "Then wait 30 seconds for the next read.",
        )
    }

    @Test
    fun `turns a flag on when the file gives it the value true`() {
        read = { """{"lanes-view": true}""" }

        assertThat(states().isOn("lanes-view")).isTrue()
    }

    @Test
    fun `turns each flag off when there is no file, even when its default is on`() {
        read = { null }

        assertThat(states().isOn("lanes-view")).isFalse()
        assertThat(states().isOn("lanes-digest")).isFalse()
    }

    @Test
    fun `logs the fix when the state file is missing`() {
        read = { null }

        states().isOn("lanes-view")

        assertThat(logLines.single()).contains(
            STATE_FILE,
            "missing",
            "`infra/environments/<env>/flags/lanes.json`",
            "The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges.",
            "Do not write it by hand on a platform.",
            "Ask the decider to set or correct the flag there.",
            "`/etc/kore/flags`",
            "On a local run only, write the file at its path.",
            "Then wait 30 seconds for the next read.",
        )
    }

    @Test
    fun `logs the parser's cause when the state file is not correct JSON`() {
        read = { "{lanes-view: true" }

        states().isOn("lanes-view")

        assertThat(logLines.single()).contains(
            "lanes.flags.state-file",
            "Unexpected character",
            "`infra/environments/<env>/flags/lanes.json`",
            "The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges.",
            "Do not write it by hand on a platform.",
            "Ask the decider to set or correct the flag there.",
            "`/etc/kore/flags`",
            "On a local run only, write one JSON object, such as {\"lanes-view\": true}, at its path.",
            "Then wait 30 seconds for the next read.",
        )
    }

    @Test
    fun `logs each entry that is not a boolean, with its flag name and the value it must hold`() {
        read = { """{"lanes-view": "true"}""" }

        val on = states().isOn("lanes-view")

        assertThat(on).isFalse()
        assertThat(logLines.single()).contains(
            "lanes-view",
            "The flag lanes-view in $STATE_FILE holds",
            "`infra/environments/<env>/flags/lanes.json`",
            "The activation path of the platform writes it, and so does the decider, through a pull request that the judge merges.",
            "Do not write it by hand on a platform.",
            "Ask the decider to set or correct the flag there.",
            "`/etc/kore/flags`",
            "On a local run only, set it to true or false at its path.",
            "Then wait 30 seconds for the next read.",
        )
    }

    @Test
    fun `turns each flag off when the file is not correct JSON`() {
        read = { "{lanes-view: true" }

        assertThat(states().isOn("lanes-view")).isFalse()
        assertThat(states().isOn("lanes-digest")).isFalse()
    }

    @Test
    fun `turns each flag off when the file cannot be read`() {
        read = { throw IOException("Permission denied") }

        assertThat(states().isOn("lanes-view")).isFalse()
        assertThat(states().isOn("lanes-digest")).isFalse()
    }

    @Test
    fun `keeps a name that the manifest does not declare off, even when the file gives it true`() {
        read = { """{"lanes-unknown": true}""" }

        assertThat(states().isOn("lanes-unknown")).isFalse()
    }

    @Test
    fun `turns off a declared flag that the file does not name, even when its default is on`() {
        read = { """{"lanes-view": true}""" }

        assertThat(states().isOn("lanes-digest")).isFalse()
    }

    @Test
    fun `reads the file again only after 30 seconds, so a change takes effect then with no restart`() {
        read = { """{"lanes-view": true}""" }
        val states = states()
        assertThat(states.isOn("lanes-view")).isTrue()

        read = { """{}""" }
        now = now.plusSeconds(29)
        assertThat(states.isOn("lanes-view")).isTrue()

        now = now.plusSeconds(1)
        assertThat(states.isOn("lanes-view")).isFalse()
    }
}
