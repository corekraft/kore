package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.OffsetDateTime
import java.util.UUID

class UndoAudienceAndReturnTest : ApiTest() {
    private val flag = "screen"

    @Test
    fun `refuses an undo of a return with UNDO_RAISES_EXPOSURE when no hold all stands`() {
        val revision = returnedToStageZero()
        val result = undo(revision, changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_RAISES_EXPOSURE", result.code())
    }

    @Test
    fun `refuses an undo of a return with UNDO_RAISES_EXPOSURE while hold all stands`() {
        val revision = returnedToStageZero()
        mirrorChecksIn(standing = true)
        val result = undo(revision, changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_RAISES_EXPOSURE", result.code())
    }

    @Test
    fun `writes no change row and keeps the revision for an undo of a return`() {
        val revision = returnedToStageZero()
        val rowsBefore = changeRows()
        val result = undo(revision, changeIdOf("return"))
        assertEquals(422, result.status(), result.text())
        assertEquals(rowsBefore, changeRows())
        assertEquals(revision, revisionOf())
    }

    @Test
    fun `lowers exposure by an undo of an audience change with a reason and no proof`() {
        val revision = userNamedAtStageOne()
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertNull(proofOfUndo())
    }

    @Test
    fun `refuses an undo of an audience change with no reason, with REASON_REQUIRED`() {
        val revision = userNamedAtStageOne()
        val rowsBefore = changeRows()
        val result = undo(revision, changeIdOf("audience"), reason = null)
        assertEquals(422, result.status(), result.text())
        assertEquals("REASON_REQUIRED", result.code())
        assertEquals(rowsBefore, changeRows())
    }

    @Test
    fun `refuses an undo of an audience change with a wrong base_revision, with REVISION_MISMATCH`() {
        val revision = userNamedAtStageOne()
        val result = undo(revision + 1, changeIdOf("audience"))
        assertEquals(409, result.status(), result.text())
        assertEquals("REVISION_MISMATCH", result.code())
    }

    @Test
    fun `sets ends_at of the audience row to the time of the undo and deletes no row`() {
        val revision = userNamedAtStageOne()
        val endsBefore = endsAtsOf("user").single()
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertEquals(1, audienceRows())
        assertEquals(undoAt().toInstant(), endsAtsOf("user").single().toInstant())
        assertTrue(endsAtsOf("user").single().isBefore(endsBefore))
    }

    @Test
    fun `answers an undo of an audience change with the change_id of a row of kind undo`() {
        val revision = userNamedAtStageOne()
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertEquals(changeIdOf("undo"), result.json().path("change_id").asLong())
    }

    @Test
    fun `adds 1 to the revision and a row of kind undo with proof null, and keeps the stage`() {
        val revision = userNamedAtStageOne()
        val stage = stageOf()
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertEquals(revision + 1, revisionOf())
        assertEquals(stage, stageOf())
        assertNull(proofOfUndo())
    }

    @Test
    fun `ends the rows of all members when an undo reverts a group change`() {
        val revision = userNamedAtStageOne()
        val grouped = namedGroup(revision)
        check(grouped.status() == 200) { grouped.text() }
        val result = undo(grouped.json().path("revision").asLong(), changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        val undoInstant = undoAt().toInstant()
        assertEquals(listOf(undoInstant, undoInstant), endsAtsOf("group").map { it.toInstant() })
        assertTrue(endsAtsOf("user").single().isAfter(undoAt()))
    }

    @Test
    fun `refuses an undo of a percentage change with UNDO_KIND_REFUSED and writes nothing`() {
        val revision = declaredAtStageOne()
        val set = setPercentage(revision, 10)
        check(set.status() == 200) { set.text() }
        val rowsBefore = changeRows()
        val result = undo(set.json().path("revision").asLong(), changeIdOf("audience"))
        assertEquals(422, result.status(), result.text())
        assertEquals("UNDO_KIND_REFUSED", result.code())
        assertEquals(rowsBefore, changeRows())
        assertEquals(revision + 1, revisionOf())
    }

    @Test
    fun `undoes an audience change while hold all stands`() {
        val revision = userNamedAtStageOne()
        mirrorChecksIn(standing = true)
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertEquals(undoAt().toInstant(), endsAtsOf("user").single().toInstant())
    }

    @Test
    fun `never extends an audience row, so an ends_at that has already passed stays`() {
        val revision = userNamedAtStageOne()
        val endsBefore = endsAtsOf("user").single()
        moveClock(Duration.ofHours(2))
        val result = undo(revision, changeIdOf("audience"))
        assertEquals(200, result.status(), result.text())
        assertEquals(endsBefore.toInstant(), endsAtsOf("user").single().toInstant())
    }

    @Test
    fun `a repeat of an audience undo with the same key answers the same change_id and writes no second row`() {
        val revision = userNamedAtStageOne()
        val audience = changeIdOf("audience")
        val key = "undo-${UUID.randomUUID()}"
        val first = undo(revision, audience, idempotencyKey = key)
        val rowsAfterFirst = changeRows()
        val second = undo(revision, audience, idempotencyKey = key)
        assertEquals(200, second.status(), second.text())
        assertEquals(first.json().path("change_id").asLong(), second.json().path("change_id").asLong())
        assertEquals(rowsAfterFirst, changeRows())
    }

    private fun undo(
        revision: Long,
        changeId: Long,
        reason: String? = "the signal went red after the change",
        idempotencyKey: String = "undo-${UUID.randomUUID()}",
    ): MvcResult {
        val reasonField = reason?.let { ",\"reason\":\"$it\"" }.orEmpty()
        return request(
            "POST", "/api/v1/apps/$app/flags/$flag/undo", PLATFORM,
            """{"base_revision":$revision,"change_id":$changeId$reasonField}""", idempotencyKey,
        )
    }

    private fun declaredAtStageOne(): Long {
        declareFlag(flag)
        passTheStageMinimum()
        val named = nameUser(flag, "user-a", 1)
        check(named.status() == 200) { named.text() }
        val advanced = advance(flag, 2)
        check(advanced.status() == 200) { advanced.text() }
        return advanced.json().path("revision").asLong()
    }

    private fun userNamedAtStageOne(): Long {
        val revision = declaredAtStageOne()
        val named = nameUser(flag, "user-a", revision)
        check(named.status() == 200) { named.text() }
        return named.json().path("revision").asLong()
    }

    private fun returnedToStageZero(): Long {
        val revision = declaredAtStageOne()
        val returned = returnFlag(flag, revision, toStage = 0)
        check(returned.status() == 200) { returned.text() }
        return returned.json().path("revision").asLong()
    }

    private fun namedGroup(revision: Long): MvcResult {
        val endsAt = clock.instant().plusSeconds(3600)
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[{"user":"user-a","ends_at":"$endsAt"},{"user":"user-b","ends_at":"$endsAt"}]}""",
            "group-${UUID.randomUUID()}",
        )
    }

    private fun setPercentage(revision: Long, percentage: Int): MvcResult =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"set the share of the test","percentage":$percentage}""",
            "percentage-${UUID.randomUUID()}",
        )

    private fun revisionOf(): Long = read(flag).json().path("revision").asLong()

    private fun stageOf(): Int = read(flag).json().path("stage").asInt()

    private fun changeIdOf(kind: String): Long =
        jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app).param("kind", kind)
            .query(Long::class.java).single()

    private fun changeRows(): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app")
            .param("app", app).query(Int::class.java).single()

    private fun audienceRows(): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app")
            .param("app", app).query(Int::class.java).single()

    private fun endsAtsOf(kind: String): List<OffsetDateTime> =
        jdbc.sql("SELECT ends_at FROM audiences WHERE app = :app AND kind = :kind ORDER BY subject_ref")
            .param("app", app).param("kind", kind)
            .query(OffsetDateTime::class.java).list().filterNotNull()

    private fun undoAt(): OffsetDateTime =
        jdbc.sql("SELECT at FROM changes WHERE app = :app AND kind = 'undo'")
            .param("app", app)
            .query(OffsetDateTime::class.java).single()

    private fun proofOfUndo(): String? =
        jdbc.sql("SELECT proof FROM changes WHERE app = :app AND kind = 'undo'")
            .param("app", app)
            .query(String::class.java).list().single()
}
