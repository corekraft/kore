package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.changes.ChangeLog
import dev.kore.flagger.evaluation.Subjects
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.MvcResult
import java.util.HexFormat
import java.util.UUID

@TestPropertySource(properties = ["flag-service.environment=local"])
class PurgeTest : ApiTest() {
    @Autowired
    private lateinit var subjects: Subjects

    @Autowired
    private lateinit var changes: ChangeLog

    private fun subject(role: String): String = "purge-$role-${UUID.randomUUID().toString().take(8)}"

    private fun hexOf(user: String): String = HexFormat.of().formatHex(subjects.ref(user))

    private fun later(): String = clock.instant().plusSeconds(3600).toString()

    private fun rowsOf(user: String): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE subject_ref = :ref").param("ref", subjects.ref(user)).query(Int::class.java).single()

    private fun rowsOfTable(table: String): List<String?> =
        jdbc.sql("SELECT row_to_json(t)::text FROM $table t ORDER BY id").query(String::class.java).list()

    private fun revisionOf(app: String, flag: String): Long =
        jdbc.sql("SELECT revision FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Long::class.java).single()

    private fun answer(result: MvcResult): Triple<Boolean, String, String> =
        Triple(result.json().path("value").asBoolean(), result.json().path("reason").stringValue(), result.json().path("variant").stringValue())

    private fun purge(
        ref: String,
        key: String? = PLATFORM,
        idempotencyKey: String? = "purge-${UUID.randomUUID()}",
        body: String? = REASON,
    ): MvcResult = request("DELETE", "/api/v1/subjects/$ref", key, body, idempotencyKey)

    @Test
    fun `purge removes one subject's rows from every app and answers 200 with the removed count`() {
        val user = subject("user")
        val other = subject("other")
        val panel = "panel-" + UUID.randomUUID().toString().take(8)
        declareFlag("screen")
        declareFlag(panel, app = EVALUATED_APP)
        declareFlag("second")
        check(nameUser("screen", user, 1).status() == 200)
        check(nameUser(panel, user, 1, app = EVALUATED_APP).status() == 200)
        check(nameUser("second", other, 1).status() == 200)
        assertEquals(2, rowsOf(user))

        val result = purge(hexOf(user))

        assertEquals(200, result.status())
        assertEquals(2, result.json().path("removed").asInt())
        assertEquals(0, rowsOf(user))
        assertEquals(1, rowsOf(other))
    }

    @Test
    fun `a subject that read on at stage 1 reads off after the purge`() {
        val user = subject("reader")
        val flag = "f-" + UUID.randomUUID().toString().take(8)
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        check(nameUser(flag, user, 1, app = EVALUATED_APP).status() == 200)
        check(advance(flag, 2, app = EVALUATED_APP).status() == 200)
        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, user)))

        purge(hexOf(user))

        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, user)))
    }

    @Test
    fun `purge removes the group rows and the test-user row of the subject and keeps the other members`() {
        val member = subject("member")
        val other = subject("member-other")
        declareFlag("beta-screen")
        declareFlag("trial")
        val members = listOf(member, other).joinToString(",") { """{"user":"$it","ends_at":"${later()}"}""" }
        check(
            request(
                "PUT", "/api/v1/apps/$app/flags/beta-screen/audience", PLATFORM,
                """{"base_revision":1,"reason":"name the beta group","group":"beta","members":[$members]}""",
                "group-${UUID.randomUUID()}",
            ).status() == 200,
        )
        val testEnds = clock.instant().plusSeconds(1800).toString()
        check(
            request(
                "PUT", "/api/v1/apps/$app/flags/trial/audience", PLATFORM,
                """{"base_revision":1,"reason":"name the test user of the trial","user":"$member","ends_at":"$testEnds","is_test_user":true}""",
                "trial-${UUID.randomUUID()}",
            ).status() == 200,
        )
        assertEquals(2, rowsOf(member))

        val result = purge(hexOf(member))

        assertEquals(200, result.status())
        assertEquals(2, result.json().path("removed").asInt())
        assertEquals(0, rowsOf(member))
        assertEquals(1, rowsOf(other))
        assertEquals(
            "beta",
            jdbc.sql("SELECT group_name FROM audiences WHERE subject_ref = :ref").param("ref", subjects.ref(other)).query(String::class.java).single(),
        )
    }

    @Test
    fun `purge leaves every row of the change log and of the stage records as it was, and the hash chain holds`() {
        val user = subject("chain")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)
        check(postStageRecord("screen", 2).status() == 201)
        val changesBefore = rowsOfTable("changes")
        val recordsBefore = rowsOfTable("stage_records")

        assertEquals(200, purge(hexOf(user)).status())

        assertEquals(changesBefore, rowsOfTable("changes"))
        assertEquals(recordsBefore, rowsOfTable("stage_records"))
        assertNull(changes.firstBrokenRow())
    }

    @Test
    fun `purge keeps the revision of each flag that named the subject`() {
        val user = subject("revision")
        val panel = "panel-" + UUID.randomUUID().toString().take(8)
        declareFlag("screen")
        declareFlag(panel, app = EVALUATED_APP)
        check(nameUser("screen", user, 1).status() == 200)
        check(nameUser(panel, user, 1, app = EVALUATED_APP).status() == 200)
        val before = listOf(revisionOf(app, "screen"), revisionOf(EVALUATED_APP, panel))

        assertEquals(200, purge(hexOf(user)).status())

        assertEquals(before, listOf(revisionOf(app, "screen"), revisionOf(EVALUATED_APP, panel)))
    }

    @Test
    fun `a second purge of the same subject with the same key answers 200 with removed 0`() {
        val user = subject("again")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)
        check(purge(hexOf(user), idempotencyKey = "purge-once").status() == 200)

        val second = purge(hexOf(user), idempotencyKey = "purge-once")

        assertEquals(200, second.status())
        assertEquals(0, second.json().path("removed").asInt())
    }

    @Test
    fun `a subject that no row holds answers 200 with removed 0`() {
        val result = purge(hexOf(subject("nobody")))

        assertEquals(200, result.status())
        assertEquals(0, result.json().path("removed").asInt())
    }

    @Test
    fun `the answer names the subject by the first 12 characters of its reference and never the raw subject`() {
        val user = subject("answer")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)
        val ref = hexOf(user)

        val result = purge(ref)

        assertEquals(ref.take(12), result.json().path("subject_ref").stringValue())
        assertFalse(result.text().contains(ref))
        assertFalse(result.text().contains(user))
    }

    @Test
    fun `a caller that is not platform-agent gets ROLE_REFUSED and no row goes`() {
        val user = subject("roles")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)

        val refused = listOf(LANE, OPERATOR, READER_KEY, APP_KEY).map { purge(hexOf(user), key = it) }

        assertEquals(listOf(403, 403, 403, 403), refused.map { it.status() })
        assertEquals(listOf("ROLE_REFUSED", "ROLE_REFUSED", "ROLE_REFUSED", "ROLE_REFUSED"), refused.map { it.code() })
        assertEquals(1, rowsOf(user))
    }

    @Test
    fun `a call with no key gets KEY_MISSING and no row goes`() {
        val user = subject("keyless")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)

        val result = purge(hexOf(user), key = null)

        assertEquals(401, result.status())
        assertEquals("KEY_MISSING", result.code())
        assertEquals(1, rowsOf(user))
    }

    @Test
    fun `a call with no Idempotency-Key gets IDEMPOTENCY_KEY_REQUIRED and no row goes`() {
        val user = subject("unkeyed")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)

        val result = purge(hexOf(user), idempotencyKey = null)

        assertEquals(400, result.status())
        assertEquals("IDEMPOTENCY_KEY_REQUIRED", result.code())
        assertEquals(1, rowsOf(user))
    }

    @Test
    fun `a call with no reason or a blank reason gets REASON_REQUIRED and no row goes`() {
        val user = subject("reasonless")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)

        val refused = listOf("{}", """{"reason":"   "}""").map { purge(hexOf(user), body = it) }

        assertEquals(listOf(422, 422), refused.map { it.status() })
        assertEquals(listOf("REASON_REQUIRED", "REASON_REQUIRED"), refused.map { it.code() })
        assertEquals(1, rowsOf(user))
    }

    @Test
    fun `a subject_ref of 63 characters, of upper-case hex or of non-hex text gets FIELD_INVALID and no row goes`() {
        val user = subject("malformed")
        declareFlag("screen")
        check(nameUser("screen", user, 1).status() == 200)
        val ref = hexOf(user)

        val refused = listOf(ref.dropLast(1), ref.uppercase(), "z".repeat(64)).map { purge(it) }

        assertEquals(listOf(400, 400, 400), refused.map { it.status() })
        assertEquals(listOf("FIELD_INVALID", "FIELD_INVALID", "FIELD_INVALID"), refused.map { it.code() })
        assertEquals(1, rowsOf(user))
    }

    companion object {
        private const val REASON = """{"reason":"the account of the subject was deleted"}"""
    }
}
