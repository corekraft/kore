package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class PercentageEvaluationTest {
    private val reader = mock(FlagReader::class.java)
    private val evaluator =
        Evaluator(
            reader,
            Subjects("0123456789abcdef0123456789abcdef"),
            Clock.fixed(Instant.parse("2026-12-18T10:00:00Z"), ZoneOffset.UTC),
        )

    private fun serve(percentage: Int?) =
        doReturn(Snapshot("service", "staged", 3, emptyMap(), emptyMap(), percentage)).`when`(reader).snapshot("app", "screen")

    @Test
    fun `a user whose bucket is under the percentage reads on`() {
        serve(2)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "screen", "user-b"))
    }

    @Test
    fun `a user whose bucket is at or above the percentage reads off`() {
        serve(53)

        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "screen", "user-a"))
    }

    @Test
    fun `a bucket of 99 reads on at 1 percent and a bucket of 100 reads off at 1 percent`() {
        serve(1)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "screen", "user-413"))
        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "screen", "user-9771"))
    }

    @Test
    fun `a higher percentage keeps every user that a lower percentage read on`() {
        val keys = listOf("user-b", "user-3707", "user-413", "user-9771", "user-a")
        serve(10)
        val lower = keys.associateWith { evaluator.evaluate("app", "screen", it) }
        serve(50)
        val higher = keys.associateWith { evaluator.evaluate("app", "screen", it) }

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), lower.getValue("user-b"))
        keys.filter { lower.getValue(it) == Evaluation.Answer(true, "TARGETING_MATCH") }.forEach { key ->
            assertEquals(
                Evaluation.Answer(true, "TARGETING_MATCH"),
                higher.getValue(key),
                "The user $key read on at 10 percent and must read on at 50 percent.",
            )
        }
    }

    @Test
    fun `a blank targeting key reads off at stage 3 and gives no bucket error`() {
        serve(100)

        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "screen", ""))
    }
}

class PercentageReadTest : ApiTest() {
    private val flag = "screen"

    private fun revision(): Long =
        jdbc.sql("SELECT revision FROM flags WHERE app = :app AND flag = :flag")
            .param("app", EVALUATED_APP).param("flag", flag).query(Long::class.java).single()

    private fun nameGroup() =
        request(
            "PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag/audience", PLATFORM,
            """{"base_revision":${revision()},"reason":"name the beta group","group":"beta","members":[{"user":"member-b","ends_at":"${clock.instant().plus(Duration.ofHours(1))}"}]}""",
            "group-${UUID.randomUUID()}",
        )

    private fun setPercentage(value: Int) =
        request(
            "PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag/audience", PLATFORM,
            """{"base_revision":${revision()},"reason":"set the share of the test","percentage":$value}""",
            "pct-${UUID.randomUUID()}",
        )

    private fun advanceAfterRecord(stage: Int): Int {
        postStageRecord(flag, revision(), stage = stage, app = EVALUATED_APP)
        return advance(flag, revision(), record = false, app = EVALUATED_APP).status()
    }

    @Test
    fun `OFREP reads the stored percentage, so a raise turns on the user whose bucket it now covers`() {
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        assertEquals(200, nameUser(flag, "named-user", revision(), app = EVALUATED_APP).status(), "The named user was refused.")
        assertEquals(200, advance(flag, revision(), app = EVALUATED_APP).status(), "Advance to stage 1 was refused.")
        passTheStageMinimum()
        assertEquals(200, nameGroup().status(), "The group was refused.")
        assertEquals(200, advanceAfterRecord(stage = 1), "Advance to stage 2 was refused.")
        passTheStageMinimum()
        assertEquals(200, setPercentage(53).status(), "The percentage 53 was refused.")
        assertEquals(200, advanceAfterRecord(stage = 2), "Advance to stage 3 was refused.")

        val below = evaluate(flag, "user-a").json()
        assertEquals(200, setPercentage(54).status(), "The raise to 54 was refused.")
        val above = evaluate(flag, "user-a").json()

        assertEquals(false, below.path("value").asBoolean())
        assertEquals(true, above.path("value").asBoolean())
        assertEquals("TARGETING_MATCH", above.path("reason").stringValue())
    }
}
