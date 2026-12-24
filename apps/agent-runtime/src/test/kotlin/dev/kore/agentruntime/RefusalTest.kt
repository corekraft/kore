package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.readText
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RefusalTest {
    @Test
    fun `each name of the list is small, hyphenated and unique`() {
        val words = Refusal.entries.map { it.word }

        assertEquals(words.size, words.toSet().size, words.toString())
        words.forEach { assertTrue(Regex("[a-z]+(-[a-z]+){1,3}").matches(it), it) }
    }

    @Test
    fun `each name of the list is used by a place of the code`() {
        val places = Files.walk(Path.of("src/main/kotlin")).use { paths ->
            paths.filter { it.fileName.toString().endsWith(".kt") && it.fileName.toString() != "Refusal.kt" }.toList()
        }
        val code = places.joinToString("\n") { it.readText() }

        Refusal.entries.forEach { assertTrue("Refusal.${it.name}" in code, it.name) }
    }
}
