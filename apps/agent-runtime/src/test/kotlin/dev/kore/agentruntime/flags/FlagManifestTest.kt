package dev.kore.agentruntime.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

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
