package dev.kore.flagger.evaluation

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class AllUsersEvaluatorTest {
    private val reader = mock(FlagReader::class.java)
    private val evaluator =
        Evaluator(
            reader,
            Subjects("0123456789abcdef0123456789abcdef"),
            Clock.fixed(Instant.parse("2026-12-18T10:00:00Z"), ZoneOffset.UTC),
        )

    private fun serve(stage: Int, source: String = "service") =
        doReturn(Snapshot(source, "staged", stage, emptyMap())).`when`(reader).snapshot("app", "flag")

    @Test
    fun `a service flag at stage 4 reads on for a key that no audience holds`() {
        serve(4)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", "user-b"))
    }

    @Test
    fun `a service flag at stage 4 reads on when the caller sends no targeting key`() {
        serve(4)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", null))
    }

    @Test
    fun `a service flag at stage 4 reads on when the targeting key is blank`() {
        serve(4)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", ""))
    }

    @Test
    fun `a service flag at stage 3 reads off when the caller sends no targeting key`() {
        serve(3)

        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "flag", null))
    }

    @Test
    fun `a file flag at stage 4 gives no answer`() {
        serve(4, source = "file")

        assertEquals(Evaluation.NotFound, evaluator.evaluate("app", "flag", "user-b"))
    }
}
