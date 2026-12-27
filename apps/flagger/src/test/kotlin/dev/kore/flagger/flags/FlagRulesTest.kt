package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.evaluation.Evaluator
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

class FlagRulesTest : ApiTest() {
    @Autowired
    private lateinit var flagStore: FlagStore

    private fun stateOf(
        flag: String,
        kind: String = "staged",
        source: String = "service",
        maximum: Int = 100,
    ) = FlagState(
        app, flag, kind, source, "undercurrent-lead", "dark-launch", LocalDate.of(2099, 1, 1), "sha256:aaa",
        0, 1, null, maximum,
    )

    private fun now(): OffsetDateTime = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)

    @Test
    fun `the store refuses a kind outside staged and boolean and keeps no row`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            flagStore.insert(stateOf("screen", kind = "canary"), now())
        }

        assertTrue(error.message.orEmpty().contains("\"staged\" or \"boolean\""), error.message)
        assertNull(flagStore.find(app, "screen"))
    }

    @Test
    fun `the store accepts the boolean kind`() {
        flagStore.insert(stateOf("screen", kind = Evaluator.BOOLEAN_KIND), now())

        assertEquals(Evaluator.BOOLEAN_KIND, flagStore.find(app, "screen")?.kind)
    }

    @Test
    fun `the store refuses a source outside file and service and keeps no row`() {
        assertThrows(IllegalArgumentException::class.java) {
            flagStore.insert(stateOf("screen", source = "other"), now())
        }

        assertNull(flagStore.find(app, "screen"))
    }

    @Test
    fun `the store accepts the file source`() {
        flagStore.insert(stateOf("screen", source = "file"), now())

        assertEquals("file", flagStore.find(app, "screen")?.source)
    }

    @Test
    fun `the store refuses a maximum percentage of 0 and of 101 and keeps no row`() {
        listOf(0, 101).forEach { maximum ->
            assertThrows(IllegalArgumentException::class.java) {
                flagStore.insert(stateOf("screen", maximum = maximum), now())
            }
        }

        assertNull(flagStore.find(app, "screen"))
    }

    @Test
    fun `the store accepts a maximum percentage of 1 and of 100`() {
        flagStore.insert(stateOf("low", maximum = 1), now())
        flagStore.insert(stateOf("high", maximum = 100), now())

        assertEquals(1, flagStore.find(app, "low")?.maxPercentage)
        assertEquals(100, flagStore.find(app, "high")?.maxPercentage)
    }

    @Test
    fun `the store refuses a percentage of 0 and keeps the stored percentage`() {
        flagStore.insert(stateOf("screen", maximum = 40), now())

        assertThrows(IllegalArgumentException::class.java) { flagStore.setPercentage(app, "screen", 0) }

        assertNull(flagStore.find(app, "screen")?.percentage)
    }

    @Test
    fun `the store accepts a percentage equal to the stored maximum`() {
        flagStore.insert(stateOf("screen", maximum = 40), now())

        flagStore.setPercentage(app, "screen", 40)

        assertEquals(40, flagStore.find(app, "screen")?.percentage)
    }

    @Test
    fun `the table keeps none of the five CHECKs once the migration runs`() {
        val names = listOf(
            "flags_stage_range",
            "flags_source_known",
            "flags_kind_known",
            "flags_max_percentage_range",
            "flags_percentage_within_maximum",
        )

        val found = jdbc.sql("SELECT conname FROM pg_constraint WHERE conrelid = 'flags'::regclass AND conname IN (:names)")
            .param("names", names)
            .query(String::class.java)
            .list()

        assertEquals(emptyList<String>(), found)
    }
}
