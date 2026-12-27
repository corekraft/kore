package dev.kore.agentruntime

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
}
