package dev.kore.agentruntime.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class FlagManifestTest {
    @Test
    fun `flags yaml of the service declares the flag of the sandbox API, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(SANDBOX_API in manifest.names)
        assertFalse(manifest.isOn(SANDBOX_API, "session-1"))
    }

    @Test
    fun `flags yaml declares the flag of the caller tokens, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(CALLER_TOKENS in manifest.names)
        assertFalse(manifest.isOn(CALLER_TOKENS, "lane-writer"))
    }

    @Test
    fun `flags yaml declares the flag of the credential filter, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue("agent-runtime.credential-filter" in manifest.names)
        assertFalse(manifest.isOn("agent-runtime.credential-filter", "factory"))
    }

    @Test
    fun `flags yaml declares the flag of the ticket work, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(TICKET_WORK in manifest.names)
        assertFalse(manifest.isOn(TICKET_WORK, "factory"))
    }

    @Test
    fun `flags yaml declares the flag of the further ticket work, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(TICKET_WORK_REPEAT in manifest.names)
        assertFalse(manifest.isOn(TICKET_WORK_REPEAT, "factory"))
    }

    @Test
    fun `flags yaml declares the flag of the ticket work of Lanes under a consent, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(TICKET_WORK_LANES in manifest.names)
        assertFalse(manifest.isOn(TICKET_WORK_LANES, "agent-nonprod-lane"))
    }

    @Test
    fun `flags yaml declares the flag of the key set time limit, and it is off`() {
        val manifest = FlagManifest.bundled()

        assertTrue(KEY_SET_TIME_LIMIT in manifest.names)
        assertFalse(manifest.isOn(KEY_SET_TIME_LIMIT, "cluster"))
    }

    @Test
    fun `flags yaml declares the flag of the transcript volume once, and it is off`() {
        val name = "agent-runtime.transcript-volume"
        val manifest = FlagManifest.bundled()
        val text = checkNotNull(FlagManifest::class.java.getResource("/flags.yaml")) { "flags.yaml is not on the classpath." }
            .readText()
        val declared = JsonMapper.builder().build().readTree(text).path("flags").values().filter {
            it.path("name").asString() == name
        }

        assertEquals(1, declared.size, "flags.yaml declares $name ${declared.size} times. Keep one declaration.")
        assertFalse(manifest.isOn(name, "kore-nonprod"))
    }

    @Test
    fun `flags yaml declares the flag of the transcript deletion once, and it is off`() {
        val name = "agent-runtime.transcript-deletion"
        val manifest = FlagManifest.bundled()
        val text = checkNotNull(FlagManifest::class.java.getResource("/flags.yaml")) { "flags.yaml is not on the classpath." }
            .readText()
        val declared = JsonMapper.builder().build().readTree(text).path("flags").values().filter {
            it.path("name").asString() == name
        }

        assertEquals(1, declared.size, "flags.yaml declares $name ${declared.size} times. Keep one declaration.")
        assertFalse(manifest.isOn(name, "kore-nonprod"))
    }

    @Test
    fun `flags yaml declares the ticket work once, with its three rollout criteria`() {
        val text = checkNotNull(FlagManifest::class.java.getResource("/flags.yaml")) { "flags.yaml is not on the classpath." }
            .readText()
        val declared = JsonMapper.builder().build().readTree(text).path("flags").values().filter {
            it.path("name").asString() == TICKET_WORK
        }

        assertEquals(1, declared.size, "flags.yaml declares $TICKET_WORK ${declared.size} times. Keep one declaration.")
        assertEquals(
            listOf(
                "a live run on kore-nonprod sends one ticket to a held marked agent sandbox through the API, and the answer reads working",
                "a live run on kore-nonprod sends one work call from the service to api.github.com and reads its answer",
                "a live run on kore-local makes a real call of the service to a host outside the list, and the call fails",
            ),
            declared.single().path("rollout").path("criteria").values().map { it.asString() },
        )
    }

    @Test
    fun `a flag reads its default for each subject, and a flag that is not declared reads off`() {
        val manifest = FlagManifest.parse("""{"flags":[{"name":"a","default":true},{"name":"b","default":false}]}""")

        assertTrue(manifest.isOn("a", "session-1"))
        assertTrue(manifest.isOn("a", "session-2"))
        assertFalse(manifest.isOn("b", "session-1"))
        assertFalse(manifest.isOn("c", "session-1"))
    }

    @Test
    fun `a file with no list of flags, or a flag with no name or no boolean default, is refused`() {
        val bad = listOf(
            "{}",
            """{"flags":[{"default":true}]}""",
            """{"flags":[{"name":"a"}]}""",
            """{"flags":[{"name":"a","default":"true"}]}""",
        )

        bad.forEach { text ->
            val failure = assertThrows(IllegalStateException::class.java, { FlagManifest.parse(text) }, text)
            assertEquals(true, failure.message?.startsWith("flags.yaml"), text)
        }
    }
}
