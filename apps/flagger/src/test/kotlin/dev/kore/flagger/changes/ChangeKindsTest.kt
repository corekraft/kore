package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.OffsetDateTime
import java.util.UUID

private val elevenKinds =
    listOf(
        "declare", "audience", "advance", "return",
        "hold", "release", "import", "retry", "restore", "undo", "stage-record",
    )

class ChangeKindsRuleTest {
    @Test
    fun `the kinds list holds exactly the eleven kinds of the changes table`() {
        assertEquals(elevenKinds.toSet(), ChangeKinds.ALL)
        assertEquals(11, ChangeKinds.ALL.size)
    }

    @Test
    fun `requireKnown accepts each of the eleven kinds`() {
        elevenKinds.forEach { ChangeKinds.requireKnown(it) }
    }

    @Test
    fun `requireKnown refuses an unknown kind and names it with the eleven kinds`() {
        val error = assertThrows(IllegalArgumentException::class.java) { ChangeKinds.requireKnown("rewind") }
        val message = error.message.orEmpty()

        assertTrue(message.contains("rewind"), message)
        elevenKinds.forEach { assertTrue(message.contains(it), message) }
    }
}

class ChangeKindsTest : ApiTest() {
    @Autowired
    private lateinit var log: ChangeLog

    private val operator = Caller("operator-main", Role.OPERATOR, null)

    private fun append(kind: String, flag: String = "screen") {
        log.append(
            ChangeRow(
                app = app,
                flag = flag,
                kind = kind,
                at = OffsetDateTime.now(),
                caller = operator,
                reason = "record the $kind of the change-kinds test",
                proofJson = null,
                audienceCount = null,
                fromStage = null,
                toStage = null,
                revisionAfter = 1,
                idempotencyKey = "$kind-${UUID.randomUUID()}",
                requestHash = "hash-$kind",
                responseStatus = 200,
                responseJson = "{}",
            ),
        )
    }

    private fun appendEachKind() {
        elevenKinds.forEach { append(it, flag = if (it == "hold") "*" else "screen") }
    }

    private fun countOf(kind: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app)
            .param("kind", kind)
            .query(Int::class.java)
            .single()

    private fun rowCount(): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app")
            .param("app", app)
            .query(Int::class.java)
            .single()

    private fun constraintNamed(name: String): Int =
        jdbc.sql("SELECT count(*) FROM pg_constraint WHERE conrelid = 'changes'::regclass AND conname = :name")
            .param("name", name)
            .query(Int::class.java)
            .single()

    private fun triggerNamed(name: String): Int =
        jdbc.sql("SELECT count(*) FROM pg_trigger WHERE tgrelid = 'changes'::regclass AND tgname = :name")
            .param("name", name)
            .query(Int::class.java)
            .single()

    @Test
    fun `changes takes a row of each of the eleven kinds`() {
        appendEachKind()

        elevenKinds.forEach { kind ->
            assertEquals(1, countOf(kind), kind)
        }
        assertEquals(
            "*",
            jdbc.sql("SELECT flag FROM changes WHERE app = :app AND kind = 'hold'")
                .param("app", app)
                .query(String::class.java)
                .single(),
        )
    }

    @Test
    fun `changes refuses a row of an unknown kind and keeps the table as it was`() {
        val rowsBefore = rowCount()

        val error = assertThrows(IllegalArgumentException::class.java) { append("rewind") }

        assertTrue(error.message.orEmpty().contains("rewind"), error.message)
        assertEquals(0, countOf("rewind"))
        assertEquals(rowsBefore, rowCount())
    }

    @Test
    fun `the hash chain checks clean after rows of all eleven kinds`() {
        appendEachKind()

        assertNull(log.firstBrokenRow())
        assertEquals(
            11,
            jdbc.sql("SELECT count(DISTINCT kind) FROM changes WHERE app = :app")
                .param("app", app)
                .query(Int::class.java)
                .single(),
        )
    }

    @Test
    fun `the migration drops the kind check and keeps the unique key and the refusal triggers`() {
        assertEquals(0, constraintNamed("changes_kind_known"))
        assertEquals(1, constraintNamed("changes_app_idempotency_key_key"))
        assertEquals(1, triggerNamed("changes_refuse_row_edit"))
        assertEquals(1, triggerNamed("changes_refuse_truncate"))
    }
}
