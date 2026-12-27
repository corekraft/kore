package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime
import java.time.temporal.ChronoUnit
import java.util.UUID

class ImportTest : ApiTest() {
    private fun fileFlag(): String = "file-" + UUID.randomUUID().toString().take(8)

    private fun declareFileFlag(flag: String, source: String = "file") =
        request(
            "PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag", PLATFORM,
            """{"kind":"boolean","source":"$source","reason":"declare the flag from its present file","owner":"undercurrent-lead","safety_pattern":"feature-flagged","expires_on":"2099-01-01","digest":"sha256:aaa"}""",
            "declare-$flag-$source",
        ).also { check(it.status() == 201) { it.text() } }

    private fun importFlag(flag: String, revision: Long, stage: Int = 1, key: String = PLATFORM, reason: String = "copy the present file value") =
        request(
            "POST", "/api/v1/apps/$EVALUATED_APP/flags/$flag/import", key,
            """{"base_revision":$revision,"stage":$stage,"reason":"$reason"}""",
            "import-$flag-$revision-$stage-${key.take(4)}",
        )

    private fun stageOf(flag: String) =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag")
            .param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single()

    private fun importRowsOf(flag: String) =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND flag = :flag AND kind = 'import'")
            .param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single()

    @Test
    fun `import of a file flag stores stage 1, keeps source file and moves the revision`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 1)

        assertEquals(200, result.status(), result.text())
        val read = read(flag, app = EVALUATED_APP).json()
        assertEquals(1, read.path("stage").asInt())
        assertEquals("file", read.path("source").stringValue())
        assertEquals(2, read.path("revision").asLong())
    }

    @Test
    fun `import of a flag that is off stores stage 0`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 1, stage = 0)

        assertEquals(200, result.status(), result.text())
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `the answer of an import holds the change_id of its row of kind import`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val changeId = importFlag(flag, 1).json().path("change_id").asLong()

        assertEquals(
            "import",
            jdbc.sql("SELECT kind FROM changes WHERE id = :id").param("id", changeId).query(String::class.java).single(),
        )
    }

    @Test
    fun `the import row has kind import and records who, when and why`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        val before = clock.instant().truncatedTo(ChronoUnit.MILLIS)

        importFlag(flag, 1, reason = "copy the present file value of stage 1")
        val after = clock.instant()

        val row =
            jdbc.sql("SELECT kind, actor, role, reason, at FROM changes WHERE app = :app AND flag = :flag AND kind = 'import'")
                .param("app", EVALUATED_APP).param("flag", flag)
                .query { rs, _ -> listOf(rs.getString("kind"), rs.getString("actor"), rs.getString("role"), rs.getString("reason")) to rs.getObject("at", OffsetDateTime::class.java) }
                .single()
        assertEquals(listOf("import", "platform-agent-test", "platform-agent", "copy the present file value of stage 1"), row.first)
        assertTrue(!row.second.toInstant().isBefore(before) && !row.second.toInstant().isAfter(after), row.second.toString())
    }

    @Test
    fun `an import to a copy that does not serve changes no OFREP answer`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        val before = evaluate(flag, "user-b")

        val imported = importFlag(flag, 1)
        assertEquals(200, imported.status(), imported.text())

        val after = evaluate(flag, "user-b")
        assertEquals(404, after.status(), after.text())
        assertEquals(before.status(), after.status())
        assertEquals(before.text(), after.text())
    }

    @Test
    fun `a caller that is not platform-agent gets ROLE_REFUSED and writes nothing`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 1, key = LANE)

        assertEquals(403, result.status(), result.text())
        assertEquals("ROLE_REFUSED", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `import of a flag with source service gives SOURCE_IS_SERVICE and writes nothing`() {
        val flag = fileFlag()
        declareFileFlag(flag, source = "service")

        val result = importFlag(flag, 1)

        assertEquals(422, result.status(), result.text())
        assertEquals("SOURCE_IS_SERVICE", result.code())
        assertEquals(0, importRowsOf(flag))
        assertEquals(0, stageOf(flag))
    }

    @Test
    fun `import with a stage above 1 gives FIELD_INVALID and writes nothing`() {
        val flag = fileFlag()
        declareFileFlag(flag)

        val result = importFlag(flag, 1, stage = 2)

        assertEquals(400, result.status(), result.text())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, importRowsOf(flag))
    }

    @Test
    fun `a second import of a flag with history gives IMPORT_HAS_HISTORY and writes no second row`() {
        val flag = fileFlag()
        declareFileFlag(flag)
        check(importFlag(flag, 1).status() == 200)

        val result = importFlag(flag, 2, stage = 0)

        assertEquals(422, result.status(), result.text())
        assertEquals("IMPORT_HAS_HISTORY", result.code())
        assertEquals(1, importRowsOf(flag))
        assertEquals(1, stageOf(flag))
    }
}
