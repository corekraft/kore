package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@org.springframework.test.context.TestPropertySource(properties = ["flag-service.environment=local"])
class PrivacyTest : ApiTest() {
    private val rolloutTables = listOf("stage_records", "holds", "hold_ceilings", "hold_all_periods")
    private val scannedTables = listOf("flags", "audiences", "changes") + rolloutTables
    private val flag = "privacy-" + UUID.randomUUID().toString().take(8)

    private class Sent(val call: PrivacyCall, val result: MvcResult)

    private class Run(val subjects: PrivacySubjects, val sent: List<Sent>)

    private fun runEveryCall(): Run {
        declareFlag(flag, app = EVALUATED_APP)
        val subjects = PrivacySubjects.fresh()
        val calls = PrivacyCalls(EVALUATED_APP, flag, clock.instant(), subjects)
        val first = calls.firstNaming()
        val firstResult = send(first)
        check(firstResult.status() == 200) { firstResult.text() }
        val changeId =
            jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND flag = :flag AND kind = 'audience'")
                .param("app", EVALUATED_APP).param("flag", flag).query(Long::class.java).single()
        val rest = (calls.afterFirstNaming(changeId) + calls.rolloutWrites()).map { Sent(it, send(it)) }
        return Run(subjects, listOf(Sent(first, firstResult)) + rest)
    }

    private fun send(call: PrivacyCall): MvcResult = request(call.method, call.path, call.key, call.body, call.idempotencyKey)

    private fun dump(table: String): String =
        jdbc.sql("SELECT coalesce(string_agg(row_to_json(t)::text, ' '), '') FROM $table t").query(String::class.java).single()

    private fun hex(text: String): String = text.toByteArray().joinToString("") { "%02x".format(it) }

    private fun keyedHash(subject: String): String =
        Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }
            .doFinal(subject.toByteArray()).joinToString("") { "%02x".format(it) }

    private fun assertNoRawSubject(where: String, text: String, subjects: PrivacySubjects) {
        subjects.byRole.forEach { (role, subject) ->
            assertFalse(text.contains(subject), "$where holds the raw subject of the $role as text")
            assertFalse(text.contains(hex(subject)), "$where holds the raw subject of the $role as lower-case hex")
        }
    }

    @Test
    fun `the only bytea columns of the flag tables are the subject reference and the two hashes`() {
        val columns =
            jdbc.sql(
                "SELECT table_name || '.' || column_name FROM information_schema.columns " +
                    "WHERE table_schema = current_schema() AND table_name IN (:tables) AND udt_name = 'bytea' ORDER BY 1",
            ).param("tables", scannedTables).query(String::class.java).list()

        assertEquals(listOf("audiences.subject_ref", "changes.prev_hash", "changes.row_hash"), columns)
    }

    @Test
    fun `the rollout tables hold text in exactly thirteen columns and no column of another type`() {
        val text =
            jdbc.sql(
                "SELECT table_name || '.' || column_name FROM information_schema.columns " +
                    "WHERE table_schema = current_schema() AND table_name IN (:tables) AND data_type = 'text'",
            ).param("tables", rolloutTables).query(String::class.java).list().filterNotNull()
        val otherTypes =
            jdbc.sql(
                "SELECT table_name || '.' || column_name || ' ' || data_type FROM information_schema.columns " +
                    "WHERE table_schema = current_schema() AND table_name IN (:tables) " +
                    "AND data_type NOT IN ('text', 'integer', 'bigint', 'boolean', 'timestamp with time zone')",
            ).param("tables", rolloutTables).query(String::class.java).list()

        assertEquals(
            listOf(
                "hold_all_periods.source_url",
                "hold_ceilings.app",
                "hold_ceilings.digest",
                "hold_ceilings.flag",
                "holds.scope",
                "holds.source_url",
                "stage_records.app",
                "stage_records.digest",
                "stage_records.flag",
                "stage_records.reference",
                "stage_records.rule",
                "stage_records.source",
                "stage_records.verdict",
            ),
            text.sorted(),
        )
        assertEquals(emptyList<String>(), otherTypes, "A rollout table has a column of another type. Review the column, then add its type to this test.")
    }

    @Test
    fun `every stored subject reference is 32 bytes long`() {
        runEveryCall()

        val stored = jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND flag = :flag")
            .param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single()
        val wrongSize = jdbc.sql("SELECT count(*) FROM audiences WHERE octet_length(subject_ref) <> 32").query(Int::class.java).single()
        assertTrue(stored > 0, "The run stored no subject reference")
        assertEquals(0, wrongSize, "A stored subject reference is not 32 bytes long")
    }

    @Test
    fun `each refused call gets its refusal, and every other call gets its own status`() {
        val run = runEveryCall()
        val refusals =
            mapOf(
                "stale base revision" to Pair(409, "REVISION_MISMATCH"),
                "same key, another user" to Pair(409, "IDEMPOTENCY_CONFLICT"),
                "ends_at that is not a time" to Pair(400, "FIELD_INVALID"),
            )
        val answers = run.sent.associateBy { it.call.name }

        refusals.forEach { (name, expected) ->
            val result = answers.getValue(name).result
            assertEquals(expected, Pair(result.status(), result.code()), name)
        }
        run.sent.filter { it.call.name !in refusals.keys }.forEach { assertEquals(it.call.status, it.result.status(), it.call.name) }
        assertEquals("true", answers.getValue("replay of the first naming").result.response.getHeader("Idempotent-Replayed"))
    }

    @Test
    fun `no dump of a flag service table holds a raw subject as text or as lower-case hex`() {
        val run = runEveryCall()

        scannedTables.forEach { table -> assertNoRawSubject("the dump of $table", dump(table), run.subjects) }
    }

    @Test
    fun `each rollout dump holds the text that its calls wrote`() {
        runEveryCall()

        assertTrue(dump("stage_records").contains("run-$flag"), "The dump of stage_records lacks the reference of the stage record.")
        assertTrue(dump("holds").contains(flag), "The dump of holds lacks the reason of the hold of every app.")
        assertTrue(dump("hold_all_periods").contains(flag), "The dump of hold_all_periods lacks the reason of the hold period.")
        assertTrue(dump("hold_ceilings").contains(flag), "The dump of hold_ceilings lacks the flag of the run.")
    }

    @Test
    fun `the audiences dump holds the keyed hash of each subject that the calls left named`() {
        val run = runEveryCall()
        val audiences = dump("audiences")

        listOf(run.subjects.testUser, run.subjects.memberOne, run.subjects.memberTwo).forEach { subject ->
            assertTrue(audiences.contains(keyedHash(subject)), "The audiences dump lacks the keyed hash of a named subject")
        }
    }

    @Test
    fun `no answer of a call that carries a subject holds a raw subject as text or as lower-case hex`() {
        val run = runEveryCall()

        run.sent.forEach { sent -> assertNoRawSubject("the answer of ${sent.call.name}", sent.result.text(), run.subjects) }
    }
}
