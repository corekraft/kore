package dev.kore.bff.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

class FlagReaderTest {
    @TempDir
    lateinit var directory: Path

    private var clock: Instant = Instant.parse("2026-12-07T00:00:00Z")

    private fun reader(): FlagReader = FlagReader(directory) { clock }

    private fun writeFlags(text: String) {
        Files.writeString(directory.resolve("flags.json"), text)
    }

    private fun advance(seconds: Long) {
        clock = clock.plusSeconds(seconds)
    }

    @Test
    fun `a missing flags file reads every flag as off`() {
        assertFalse(reader().isOn("golden-path-example-banner"))
    }

    @Test
    fun `a malformed flags file reads every flag as off`() {
        writeFlags("{\"golden-path-example-banner\": true")
        assertFalse(reader().isOn("golden-path-example-banner"))
    }

    @Test
    fun `a flags file that is not a JSON object reads every flag as off`() {
        writeFlags("[\"golden-path-example-banner\"]")
        assertFalse(reader().isOn("golden-path-example-banner"))
    }

    @Test
    fun `a flag the file does not name reads as off`() {
        writeFlags("{\"golden-path-example-banner\": true}")
        assertFalse(reader().isOn("golden-path-example-other"))
    }

    @Test
    fun `a flag the file sets to false reads as off`() {
        writeFlags("{\"golden-path-example-banner\": false}")
        assertFalse(reader().isOn("golden-path-example-banner"))
    }

    @Test
    fun `a flag whose value is not a JSON boolean reads as off`() {
        writeFlags("{\"golden-path-example-banner\": \"true\"}")
        assertFalse(reader().isOn("golden-path-example-banner"))
    }

    @Test
    fun `a flag turned on in the file is read only after the 30-second re-read`() {
        writeFlags("{\"golden-path-example-banner\": false}")
        val flags = reader()
        assertFalse(flags.isOn("golden-path-example-banner"))

        writeFlags("{\"golden-path-example-banner\": true}")
        advance(29)
        assertFalse(flags.isOn("golden-path-example-banner"))

        advance(1)
        assertTrue(flags.isOn("golden-path-example-banner"))
    }

    @Test
    fun `a flags file removed after a read reads as off once the re-read is due`() {
        writeFlags("{\"golden-path-example-banner\": true}")
        val flags = reader()
        assertTrue(flags.isOn("golden-path-example-banner"))

        Files.delete(directory.resolve("flags.json"))
        advance(29)
        assertTrue(flags.isOn("golden-path-example-banner"))

        advance(1)
        assertFalse(flags.isOn("golden-path-example-banner"))
    }

    @Test
    fun `the states name every flag the file sets to a boolean, with its value`() {
        writeFlags("{\"golden-path-example-banner\": true, \"golden-path-example-other\": false}")
        assertEquals(
            mapOf("golden-path-example-banner" to true, "golden-path-example-other" to false),
            reader().states(),
        )
    }

    @Test
    fun `a flag whose value is not a JSON boolean is left out of the states`() {
        writeFlags("{\"golden-path-example-banner\": \"true\", \"golden-path-example-other\": true}")
        assertEquals(mapOf("golden-path-example-other" to true), reader().states())
    }

    @Test
    fun `the states of a missing flags file are empty`() {
        assertEquals(emptyMap<String, Boolean>(), reader().states())
    }

    @Test
    fun `the states follow the same 30-second re-read as the flags`() {
        writeFlags("{\"golden-path-example-banner\": false}")
        val flags = reader()
        assertEquals(mapOf("golden-path-example-banner" to false), flags.states())

        writeFlags("{\"golden-path-example-banner\": true}")
        advance(29)
        assertEquals(mapOf("golden-path-example-banner" to false), flags.states())

        advance(1)
        assertEquals(mapOf("golden-path-example-banner" to true), flags.states())
    }

    @Test
    fun `reads the flags file of a directory mount through the kubelet's symlinks`() {
        mountLikeKubelet("{\"golden-path-example-banner\": true}")

        assertTrue(reader().isOn("golden-path-example-banner"))
    }

    private fun mountLikeKubelet(text: String) {
        val payload = Files.createDirectory(directory.resolve(TIMESTAMPED_DIRECTORY))
        Files.writeString(payload.resolve("flags.json"), text)
        Files.createSymbolicLink(directory.resolve(DATA_LINK), Path.of(TIMESTAMPED_DIRECTORY))
        Files.createSymbolicLink(directory.resolve("flags.json"), Path.of(DATA_LINK).resolve("flags.json"))
    }

    private companion object {
        const val TIMESTAMPED_DIRECTORY = "..2026_12_07"
        const val DATA_LINK = "..data"
    }
}
