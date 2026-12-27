package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class PercentageTest {
    private val json = JsonMapper.builder().build()

    private fun body(text: String) = json.readTree(text)

    private fun refusal(text: String, maximum: Int): ApiException =
        assertThrows(ApiException::class.java) { percentageOf(body(text), "percentage", maximum) }

    @Test
    fun `a whole number from 1 up to the maximum is the percentage`() {
        assertEquals(1, percentageOf(body("""{"percentage":1}"""), "percentage", 40))
        assertEquals(40, percentageOf(body("""{"percentage":40}"""), "percentage", 40))
    }

    @Test
    fun `zero is refused with FIELD_INVALID and the message names the field and the range`() {
        val error = refusal("""{"percentage":0}""", 40)

        assertEquals("FIELD_INVALID", error.code)
        assertEquals("The field \"percentage\" must be a whole number from 1 to 40.", error.message)
    }

    @Test
    fun `a number above the maximum is refused with FIELD_INVALID`() {
        assertEquals("FIELD_INVALID", refusal("""{"percentage":41}""", 40).code)
    }

    @Test
    fun `text, a fraction and a missing field are refused with FIELD_INVALID`() {
        listOf("""{"percentage":"10"}""", """{"percentage":10.5}""", """{}""").forEach { text ->
            assertEquals("FIELD_INVALID", refusal(text, 100).code, text)
        }
    }

    @Test
    fun `a number too large for an int is refused and does not wrap to a small value`() {
        assertEquals("FIELD_INVALID", refusal("""{"percentage":4294967297}""", 100).code)
    }
}
