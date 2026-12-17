package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class StartupTest {
    @Test
    fun `a missing or short subject key refuses to start and names the setting`() {
        val error = assertThrows(IllegalStateException::class.java) { Subjects("short") }

        assertEquals(
            "flag-service.subject-key is not set or shorter than 32 characters. Set FLAG_SERVICE_SUBJECT_KEY from the secrets store; the service keeps only a keyed hash of a subject.",
            error.message,
        )
    }

    @Test
    fun `an unknown hold gate mode refuses to start`() {
        val error = assertThrows(IllegalStateException::class.java) { HoldGate("open") }

        assertEquals("flag-service.hold-gate must be closed or none-built, not \"open\"", error.message)
    }

    @Test
    fun `a subject ref is the same for the same subject and differs for another`() {
        val subjects = Subjects("k".repeat(32))

        assertEquals(subjects.ref("a").toList(), subjects.ref("a").toList())
        assertEquals(false, subjects.ref("a").contentEquals(subjects.ref("b")))
        assertEquals(32, subjects.ref("a").size)
    }

    @Test
    fun `a roles row with the role app and no app refuses to start`() {
        val error = assertThrows(IllegalStateException::class.java) { loadRoles("- {actor: some-app, role: app, key_sha256: ${"a".repeat(64)}}") }

        assertEquals("roles.yaml row some-app has the role app and names no app. Add the field app.", error.message)
    }

    @Test
    fun `a roles row with no key_sha256 field refuses to start and names the field`() {
        val error = assertThrows(IllegalStateException::class.java) { loadRoles("- {actor: lane-a, role: lane-agent}") }

        assertEquals("roles.yaml row lane-a has no field key_sha256. Add the field key_sha256.", error.message)
    }

    @Test
    fun `a roles row with an upper-case key_sha256 refuses to start`() {
        val error = assertThrows(IllegalStateException::class.java) { loadRoles("- {actor: lane-a, role: lane-agent, key_sha256: ${"A".repeat(64)}}") }

        assertEquals(
            "roles.yaml row lane-a has a key_sha256 that is not lower-case hex. Use only 0 to 9 and a to f.",
            error.message,
        )
    }

    @Test
    fun `a roles row with a key_sha256 of 63 characters refuses to start and counts them`() {
        val error = assertThrows(IllegalStateException::class.java) { loadRoles("- {actor: lane-a, role: lane-agent, key_sha256: ${"a".repeat(63)}}") }

        assertEquals(
            "roles.yaml row lane-a has a key_sha256 of 63 characters. Use 64 lower-case hex characters.",
            error.message,
        )
    }

    @Test
    fun `two roles rows with the same key_sha256 refuse to start and name both rows`() {
        val digest = "b".repeat(64)

        val error =
            assertThrows(IllegalStateException::class.java) {
                loadRoles(
                    "- {actor: lane-a, role: lane-agent, key_sha256: $digest}\n  - {actor: lane-b, role: lane-agent, key_sha256: $digest}",
                )
            }

        assertEquals("roles.yaml rows lane-a and lane-b have the same key_sha256. Give each row its own key.", error.message)
    }

    private fun loadRoles(row: String): Callers {
        val file = java.nio.file.Files.createTempFile("roles", ".yaml")
        java.nio.file.Files.writeString(file, "rows:\n  $row\n")

        return Callers("file:$file", org.springframework.core.io.DefaultResourceLoader(), null)
    }
}
