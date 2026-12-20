package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class StageRecordTest : ApiTest() {
    private fun post(
        flag: String = "screen",
        key: String? = "stage-record-${app}-${flag}-${System.nanoTime()}",
        body: String = record(),
        callerKey: String = PLATFORM,
    ) = request("POST", "/api/v1/apps/$app/flags/$flag/stage-records", callerKey, body, key)

    private fun record(
        stage: Int = 0,
        verdict: String = "confirmed",
        treatedUsers: Int = 40,
        treatedBadUsers: Int = 0,
        controlUsers: Int = 38,
        controlBadUsers: Int = 1,
        reason: String = "stage 0 baseline of the control group",
        source: String? = "live-run",
        reference: String? = "run-0001",
    ) = """{"stage":$stage,"digest":"sha256:aaa","verdict":"$verdict","treated_users":$treatedUsers,"treated_bad_users":$treatedBadUsers,"control_users":$controlUsers,"control_bad_users":$controlBadUsers${field("source", source)}${field("reference", reference)},"reason":"$reason","evaluation_errors":[]}"""

    private fun field(name: String, value: String?) = if (value == null) "" else ""","$name":"$value""""

    private fun storedRecords(flag: String = "screen") =
        jdbc.sql(
            "SELECT stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, source, reference " +
                "FROM stage_records WHERE app = :app AND flag = :flag ORDER BY id",
        ).param("app", app).param("flag", flag)
            .query { rs, _ -> listOf(rs.getInt(1), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getInt(5), rs.getInt(6), rs.getInt(7), rs.getString(8), rs.getString(9)) }
            .list()

    @Test
    fun `a stage record that platform-agent posts is stored and reads back with its counts, digest, source and reference`() {
        declareFlag("screen")

        val result = post(body = record(stage = 1, verdict = "refuted", treatedUsers = 40, treatedBadUsers = 3, controlUsers = 38, controlBadUsers = 1))

        assertEquals(201, result.status(), result.text())
        assertEquals("live-run", result.json().path("source").stringValue())
        assertEquals("run-0001", result.json().path("reference").stringValue())
        assertEquals(
            listOf(listOf(1, "sha256:aaa", "refuted", 40, 3, 38, 1, "live-run", "run-0001")),
            storedRecords(),
        )
    }

    @Test
    fun `a stage record for stage 0 uses the same form and is accepted`() {
        declareFlag("screen")

        val result = post(body = record(stage = 0))

        assertEquals(201, result.status(), result.text())
        assertEquals(listOf(0), storedRecords().map { it[0] })
    }

    @Test
    fun `a caller that is not platform-agent gets ROLE_REFUSED and no record is stored`() {
        declareFlag("screen")

        listOf(LANE, OPERATOR, APP_KEY).forEach { caller ->
            val result = post(callerKey = caller)

            assertEquals(403, result.status(), caller)
            assertEquals("ROLE_REFUSED", result.code(), caller)
        }
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `the same key and body replay the stored record and write no second record`() {
        declareFlag("screen")
        val first = post(key = "replay-$app")
        val second = post(key = "replay-$app")

        assertEquals(201, second.status())
        assertEquals(first.text(), second.text())
        assertEquals("true", second.response.getHeader("Idempotent-Replayed"))
        assertEquals(1, storedRecords().size)
    }

    @Test
    fun `the same key with another body is refused with IDEMPOTENCY_CONFLICT`() {
        declareFlag("screen")
        post(key = "conflict-$app", body = record(stage = 0))

        val result = post(key = "conflict-$app", body = record(stage = 1))

        assertEquals("IDEMPOTENCY_CONFLICT", result.code())
        assertEquals(1, storedRecords().size)
    }

    @Test
    fun `a record with a verdict the service does not know is refused and names the allowed verdicts`() {
        declareFlag("screen")

        val result = post(body = record(verdict = "maybe"))

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(true, result.json().path("message").stringValue().contains("confirmed, refuted or inconclusive"))
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a record whose bad users outnumber its users is refused`() {
        declareFlag("screen")

        val result = post(body = record(treatedUsers = 2, treatedBadUsers = 3))

        assertEquals("FIELD_INVALID", result.code())
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a record for a flag that is not declared is refused with FLAG_NOT_FOUND`() {
        val result = post(flag = "missing")

        assertEquals(404, result.status())
        assertEquals("FLAG_NOT_FOUND", result.code())
    }

    @Test
    fun `a record with no source is refused with FIELD_MISSING and stores nothing`() {
        declareFlag("screen")

        val result = post(body = record(source = null))

        assertEquals(400, result.status())
        assertEquals("FIELD_MISSING", result.code())
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a record with a blank reference is refused with FIELD_INVALID and stores nothing`() {
        declareFlag("screen")

        val result = post(body = record(reference = " "))

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a record with the source other is refused with FIELD_INVALID and its message names the three sources`() {
        declareFlag("screen")

        val result = post(body = record(source = "other"))

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(
            true,
            result.json().path("message").stringValue().contains("live-run, owner-waiver or platform-window"),
            result.text(),
        )
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a record with the source live-run, owner-waiver or platform-window is stored`() {
        declareFlag("screen")

        listOf("live-run", "owner-waiver", "platform-window").forEach { source ->
            val result = post(body = record(source = source))

            assertEquals(201, result.status(), result.text())
        }
        assertEquals(listOf("live-run", "owner-waiver", "platform-window"), storedRecords().map { it[7] })
    }

    @Test
    fun `a record with a blank reason is refused with REASON_REQUIRED`() {
        declareFlag("screen")

        assertEquals("REASON_REQUIRED", post(body = record(reason = " ")).code())
        assertEquals(emptyList<List<Any>>(), storedRecords())
    }

    @Test
    fun `a stored record writes one change row of kind stage-record that names who posted it`() {
        declareFlag("screen")

        post(key = "change-row-$app")

        val row =
            jdbc.sql("SELECT actor, role, reason FROM changes WHERE app = :app AND kind = 'stage-record'")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString(1), rs.getString(2), rs.getString(3)) }
                .single()
        assertEquals(listOf("platform-agent-test", "platform-agent", "stage 0 baseline of the control group"), row)
    }
}
