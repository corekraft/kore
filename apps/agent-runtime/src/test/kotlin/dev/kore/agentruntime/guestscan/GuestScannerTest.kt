package dev.kore.agentruntime.guestscan

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class GuestScannerTest {
    private val needle = listOf("fake", "needle").joinToString("-")
    private val scanner = GuestScanner(listOf(needle))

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

    @Test
    fun `the scan finds a needle in a file of the guest and names the path`() {
        val guest = FakeGuest(
            files = listOf(
                file("/etc/hostname", "sandbox-one"),
                file("/home/agent/.netrc", "login agent password $needle trailing"),
            ),
        )

        val findings = scanner.scan(guest)

        assertEquals(listOf(Finding("file /home/agent/.netrc")), findings)
        assertFalse(findings.toString().contains(needle))
    }

    @Test
    fun `the scan finds a needle in the environment of the guest and names the variable`() {
        val guest = FakeGuest(environment = mapOf("PATH" to "/usr/bin", "API_KEY" to "prefix-$needle"))

        val findings = scanner.scan(guest)

        assertEquals(listOf(Finding("env API_KEY")), findings)
        assertFalse(findings.toString().contains(needle))
    }

    @Test
    fun `the scan finds a needle in a command line of the guest and names its index`() {
        val guest = FakeGuest(commandLines = listOf("/sbin/init", "agent --token=$needle"))

        val findings = scanner.scan(guest)

        assertEquals(listOf(Finding("cmdline 1")), findings)
        assertFalse(findings.toString().contains(needle))
    }

    @Test
    fun `the scan of a clean guest finds nothing`() {
        val guest = FakeGuest(
            files = listOf(file("/etc/hostname", "sandbox-one")),
            environment = mapOf("PATH" to "/usr/bin"),
            commandLines = listOf("/sbin/init"),
        )

        assertTrue(scanner.scan(guest).isEmpty())
    }

    @Test
    fun `a scanner with no non-empty needle is refused, so a clean result always has something that it looked for`() {
        val noNeedles = assertThrows(IllegalArgumentException::class.java) { GuestScanner(emptyList()) }
        val onlyEmpty = assertThrows(IllegalArgumentException::class.java) { GuestScanner(listOf("", "")) }

        val expected = "GuestScanner got no non-empty needle; give it at least one non-empty needle"
        assertEquals(expected, noNeedles.message)
        assertEquals(expected, onlyEmpty.message)
    }
}
