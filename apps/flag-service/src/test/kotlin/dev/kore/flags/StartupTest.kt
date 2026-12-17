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
        val file = java.nio.file.Files.createTempFile("roles", ".yaml")
        java.nio.file.Files.writeString(file, "rows:\n  - {actor: some-app, role: app, key_sha256: aa}\n")

        val error =
            assertThrows(IllegalStateException::class.java) {
                Callers("file:$file", org.springframework.core.io.DefaultResourceLoader())
            }

        assertEquals("roles.yaml row some-app has the role app and names no app. Add the field app.", error.message)
    }
}
