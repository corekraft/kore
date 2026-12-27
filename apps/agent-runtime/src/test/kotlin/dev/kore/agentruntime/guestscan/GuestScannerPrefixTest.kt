package dev.kore.agentruntime.guestscan

import java.util.UUID
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

class GuestScannerPrefixTest {
    private val needle = listOf("fake", "needle").joinToString("-")
    private val scanner = GuestScanner(listOf(needle))

    private val modelKeyPrefix = listOf("sk", "ant", "").joinToString("-")
    private val gitHostPrefix = listOf("ghp", "").joinToString("_")
    private val ghClientPrefix = listOf("gho", "").joinToString("_")

    private class FakeGuest(
        private val files: List<GuestFile> = emptyList(),
        private val environment: Map<String, String> = emptyMap(),
        private val commandLines: List<String> = emptyList(),
    ) : GuestView {
        override fun files(): Sequence<GuestFile> = files.asSequence()

        override fun environment(): Map<String, String> = environment

        override fun commandLines(): List<String> = commandLines
    }

    private fun file(path: String, text: String) = GuestFile(path, text.toByteArray(Charsets.UTF_8))

    private fun fakeValue(prefix: String) = prefix + UUID.randomUUID().toString().replace("-", "")

    private fun assertPrefixIsFound(prefix: String) {
        val value = fakeValue(prefix)
        val guest = FakeGuest(
            files = listOf(
                file("/etc/hostname", "sandbox-one"),
                file("/home/agent/.config/tool", "login agent password $value trailing"),
            ),
            environment = mapOf("PATH" to "/usr/bin", "API_KEY" to value),
            commandLines = listOf("/sbin/init", "agent --token=$value"),
        )

        val findings = scanner.scan(guest)

        assertEquals(
            listOf(
                Finding("file /home/agent/.config/tool"),
                Finding("env API_KEY"),
                Finding("cmdline 1"),
            ),
            findings,
        )
        assertFalse(findings.toString().contains(value))
        assertFalse(findings.toString().contains(prefix))
    }

    @Test
    fun `the scan finds a model-key prefix at the start of a value and names its place`() {
        assertPrefixIsFound(modelKeyPrefix)
    }

    @Test
    fun `the scan finds a git-host prefix at the start of a value and names its place`() {
        assertPrefixIsFound(gitHostPrefix)
    }

    @Test
    fun `the scan finds a gh-client prefix at the start of a value and names its place`() {
        assertPrefixIsFound(ghClientPrefix)
    }
}
