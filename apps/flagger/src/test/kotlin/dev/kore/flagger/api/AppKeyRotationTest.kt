package dev.kore.flagger.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.core.io.DefaultResourceLoader
import org.springframework.http.HttpStatus
import org.yaml.snakeyaml.Yaml
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.UUID

class AppKeyRotationTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `two keys of one app both give the app role and the same app`() {
        val oldKey = newKey()
        val newKey = newKey()
        val callers = callersFrom(
            appRow("checkout-old", "checkout", oldKey),
            appRow("checkout-new", "checkout", newKey),
        )

        assertEquals(Caller("checkout-old", Role.APP, "checkout"), callers.resolve("Bearer $oldKey"))
        assertEquals(Caller("checkout-new", Role.APP, "checkout"), callers.resolve("Bearer $newKey"))
    }

    @Test
    fun `a third app row keeps its own app and the rotation keys of the first app stay with it`() {
        val oldKey = newKey()
        val newKey = newKey()
        val catalogKey = newKey()
        val callers = callersFrom(
            appRow("checkout-old", "checkout", oldKey),
            appRow("checkout-new", "checkout", newKey),
            appRow("catalog", "catalog", catalogKey),
        )

        assertEquals("catalog", callers.resolve("Bearer $catalogKey").app)
        assertEquals("checkout", callers.resolve("Bearer $oldKey").app)
        assertEquals("checkout", callers.resolve("Bearer $newKey").app)
    }

    @Test
    fun `a retired key is refused with KEY_UNKNOWN once its row leaves the file and the new key still resolves`() {
        val retiredKey = newKey()
        val currentKey = newKey()
        val overlap = callersFrom(
            appRow("checkout-old", "checkout", retiredKey),
            appRow("checkout-new", "checkout", currentKey),
        )
        assertEquals("checkout", overlap.resolve("Bearer $retiredKey").app)

        val afterRemoval = callersFrom(appRow("checkout-new", "checkout", currentKey))

        val error = assertThrows(ApiException::class.java) {
            afterRemoval.resolve("Bearer $retiredKey")
        }
        assertEquals(HttpStatus.UNAUTHORIZED, error.status)
        assertEquals("KEY_UNKNOWN", error.code)
        assertEquals("checkout", afterRemoval.resolve("Bearer $currentKey").app)
    }

    @Test
    fun `every row of the shipped roles file has only the four fields and a SHA-256 digest`() {
        Callers("classpath:roles.yaml", DefaultResourceLoader(), null)
        val resource = DefaultResourceLoader().getResource("classpath:roles.yaml")
        val document = resource.inputStream.use { Yaml().load<Map<String, Any?>>(it) }
        val rows = (document["rows"] as? List<*>) ?: emptyList<Any>()
        val allowedFields = setOf("actor", "role", "app", "key_sha256")
        val hexDigest = Regex("[0-9a-f]{64}")

        val badFields = rows.map { it as Map<*, *> }.flatMap { row ->
            (row.keys.map { it.toString() } - allowedFields).map { field -> "${row["actor"]} has the field $field" }
        }
        val badDigests = rows.map { it as Map<*, *> }
            .filter { !hexDigest.matches(it["key_sha256"]?.toString().orEmpty()) }
            .map { "${it["actor"]} has no 64 lower-case hex key_sha256" }

        assertEquals(emptyList<String>(), badFields)
        assertEquals(emptyList<String>(), badDigests)
    }

    private fun appRow(actor: String, app: String, key: String) =
        "  - {actor: $actor, role: app, app: $app, key_sha256: ${sha(key)}}"

    private fun callersFrom(vararg rows: String): Callers {
        val file = Files.createTempFile(directory, "roles", ".yaml")
        Files.writeString(file, "rows:\n" + rows.joinToString("\n") + "\n")
        return Callers("file:$file", DefaultResourceLoader(), null)
    }

    private fun newKey(): String = UUID.randomUUID().toString() + UUID.randomUUID().toString()

    private fun sha(key: String) =
        MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }
}
