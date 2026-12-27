package dev.kore.flagger.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.core.io.DefaultResourceLoader
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.UUID

class ReaderRoleTest : ApiTest() {
    @Test
    fun `a reader key reads one flag, the flag list and the history of one app`() {
        declareFlag("screen")

        assertEquals(
            listOf(200, 200, 200),
            listOf(
                read("screen", READER_KEY).status(),
                request("GET", "/api/v1/apps/$app/flags", READER_KEY).status(),
                request("GET", "/api/v1/apps/$app/flags/screen/history", READER_KEY).status(),
            ),
        )
    }

    @Test
    fun `a reader key reads the same three calls of a second app`() {
        val other = "other-" + UUID.randomUUID().toString().take(8)
        declareFlag("screen", app = other)

        assertEquals(
            listOf(200, 200, 200),
            listOf(
                read("screen", READER_KEY, app = other).status(),
                request("GET", "/api/v1/apps/$other/flags", READER_KEY).status(),
                request("GET", "/api/v1/apps/$other/flags/screen/history", READER_KEY).status(),
            ),
        )
    }

    @Test
    fun `a reader key is refused a write with ROLE_REFUSED`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/screen", READER_KEY, "{}", "k1")

        assertEquals(403, result.status())
        assertEquals("ROLE_REFUSED", result.code())
    }

    @Test
    fun `a reader key is refused OFREP evaluate with ROLE_REFUSED`() {
        val result = evaluate("screen", "u", READER_KEY)

        assertEquals(403, result.status())
        assertEquals("ROLE_REFUSED", result.code())
    }
}

class ReaderRowLoadTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `a reader row that names no app loads`() {
        val callers = callersFrom("- {actor: reader-only, role: reader, key_sha256: ${sha(READER_ONLY_KEY)}}")

        val caller = callers.resolve("Bearer $READER_ONLY_KEY")

        assertEquals(Role.READER, caller.role)
        assertNull(caller.app)
    }

    @Test
    fun `an app row that names no app does not load`() {
        val error = assertThrows(IllegalStateException::class.java) {
            callersFrom("- {actor: app-without-name, role: app, key_sha256: ${sha(READER_ONLY_KEY)}}")
        }

        assertEquals(
            "roles.yaml row app-without-name has the role app and names no app. Add the field app.",
            error.message,
        )
    }

    private fun callersFrom(row: String): Callers {
        val file = directory.resolve("roles.yaml")
        Files.writeString(file, "rows:\n  $row\n")
        return Callers("file:$file", DefaultResourceLoader(), null)
    }

    private fun sha(key: String) =
        MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }

    private companion object {
        const val READER_ONLY_KEY = "reader-only-key"
    }
}
