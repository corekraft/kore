package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import java.security.MessageDigest
import java.time.Duration
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class GroupAudienceTest : ApiTest() {
    private fun keyed(user: String): ByteArray =
        Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }.doFinal(user.toByteArray())

    private fun sha256(text: String) = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

    private fun member(user: String, endsAt: String) = """{"user":"$user","ends_at":"$endsAt"}"""

    private fun nameGroup(flag: String, revision: Long, members: String, group: String = "beta", app: String = this.app) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"$group","members":[$members]}""",
            "group-${UUID.randomUUID()}",
        )

    private fun groupRows() =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND kind = 'group'").param("app", app).query(Int::class.java).single()

    private fun later() = clock.instant().plusSeconds(3600).toString()

    @Test
    fun `naming a group of two members stores both as group rows and answers audience_count 2`() {
        declareFlag("screen")

        val result = nameGroup("screen", 1, member("user-a", later()) + "," + member("user-b", later()))

        assertEquals(200, result.status())
        assertEquals(2, result.json().path("audience_count").asInt())
        val rows =
            jdbc.sql("SELECT kind, group_name, subject_ref FROM audiences WHERE app = :app ORDER BY id").param("app", app)
                .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getBytes(3)) }.list()
        assertEquals(listOf("group", "group"), rows.map { it.first })
        assertEquals(listOf("beta", "beta"), rows.map { it.second })
        assertArrayEquals(keyed("user-a"), rows[0].third)
        assertArrayEquals(keyed("user-b"), rows[1].third)
    }

    @Test
    fun `no raw member user reaches the table, the change log or the answer`() {
        declareFlag("screen")

        val result = nameGroup("screen", 1, member("user-raw-needle-9", later()))

        assertEquals(200, result.status())
        val everywhere =
            listOf("audiences", "changes").map { table ->
                jdbc.sql("SELECT row_to_json(t)::text FROM $table t WHERE app = :app").param("app", app).query(String::class.java).list().joinToString()
            }.joinToString() + result.text()
        assertFalse(everywhere.contains("user-raw-needle-9"))
    }

    @Test
    fun `the request hash of a group call holds the keyed reference of each member and not the raw user`() {
        declareFlag("screen")
        val endsAt = later()
        val body = """{"base_revision":1,"reason":"name the beta group","group":"beta","members":[${member("user-guess-1", endsAt)}]}"""
        request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, body, "group-hash-1")

        val stored = jdbc.sql("SELECT request_hash FROM changes WHERE app = :app AND kind = 'audience'").param("app", app).query(String::class.java).single()
        val ref = keyed("user-guess-1").joinToString("") { "%02x".format(it) }
        assertEquals(sha256("PUT /apps/$app/flags/screen/audience\n" + body.replace("user-guess-1", ref)), stored)
    }

    @Test
    fun `a member whose end time has passed or lies more than 30 days away gives AUDIENCE_END_INVALID and stores nothing`() {
        declareFlag("screen")
        val past = clock.instant().minusSeconds(60).toString()
        val far = clock.instant().plus(Duration.ofDays(31)).toString()

        val passed = nameGroup("screen", 1, member("user-a", past) + "," + member("user-b", later()))
        val distant = nameGroup("screen", 1, member("user-a", later()) + "," + member("user-b", far))

        assertEquals(listOf(422, 422), listOf(passed.status(), distant.status()))
        assertEquals(listOf("AUDIENCE_END_INVALID", "AUDIENCE_END_INVALID"), listOf(passed.code(), distant.code()))
        assertEquals(0, groupRows())
    }

    @Test
    fun `a group with no member gives AUDIENCE_INCOMPLETE and stores nothing`() {
        declareFlag("screen")

        val result = nameGroup("screen", 1, "")

        assertEquals(422, result.status())
        assertEquals("AUDIENCE_INCOMPLETE", result.code())
        assertEquals(0, groupRows())
    }

    @Test
    fun `a group that names one user twice is refused with FIELD_INVALID and stores nothing`() {
        declareFlag("screen")

        val result = nameGroup("screen", 1, member("user-a", later()) + "," + member("user-a", later()))

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        val prefix = keyed("user-a").joinToString("") { "%02x".format(it) }.take(12)
        assertTrue(result.text().contains(prefix))
        assertFalse(result.text().contains("user-a"))
        assertEquals(0, groupRows())
    }

    @Test
    fun `a body that names both a user and a group is refused with FIELD_INVALID and changes nothing`() {
        declareFlag("screen")

        val result =
            request(
                "PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM,
                """{"base_revision":1,"reason":"r","user":"user-a","group":"beta","members":[${member("user-b", later())}]}""",
                "both-$app",
            )

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, groupRows())
    }

    @Test
    fun `the table refuses a group row with no group name`() {
        declareFlag("screen")

        assertThrows(DataAccessException::class.java) {
            jdbc.sql(
                "INSERT INTO audiences (app, flag, kind, subject_ref, ends_at, added_by, added_at) VALUES (:app, 'screen', 'group', :ref, now(), 'x', now())",
            ).param("app", app).param("ref", keyed("user-a")).update()
        }
    }

    @Test
    fun `the table refuses a second group row for one user in one group`() {
        declareFlag("screen")
        val insert =
            "INSERT INTO audiences (app, flag, kind, group_name, subject_ref, ends_at, added_by, added_at) " +
                "VALUES (:app, 'screen', 'group', 'beta', :ref, now(), 'x', now())"
        jdbc.sql(insert).param("app", app).param("ref", keyed("user-a")).update()

        assertThrows(DataAccessException::class.java) {
            jdbc.sql(insert).param("app", app).param("ref", keyed("user-a")).update()
        }
    }

    @Test
    fun `a group alone does not name the user that stage 1 needs, so advance still refuses with AUDIENCE_INCOMPLETE`() {
        declareFlag("screen")
        passTheStageMinimum()
        nameGroup("screen", 1, member("user-a", later()))

        val result = advance("screen", 2)

        assertEquals(422, result.status())
        assertEquals("AUDIENCE_INCOMPLETE", result.code())
    }

    @Test
    fun `the named user reads on at stage 1 and a group member does not`() {
        val flag = "f-" + UUID.randomUUID().toString().take(8)
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1, app = EVALUATED_APP).status() == 200)
        check(nameGroup(flag, 2, member("member-b", later()), app = EVALUATED_APP).status() == 200)
        check(advance(flag, 3, app = EVALUATED_APP).status() == 200)

        assertTrue(evaluate(flag, "user-a").json().path("value").asBoolean())
        assertFalse(evaluate(flag, "member-b").json().path("value").asBoolean())
    }

    @Test
    fun `with the group switch off, a stored group member reads off with reason DEFAULT`() {
        val flag = "f-" + UUID.randomUUID().toString().take(8)
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1, app = EVALUATED_APP).status() == 200)
        check(advance(flag, 2, app = EVALUATED_APP).status() == 200)
        check(nameGroup(flag, 3, member("member-b", later()), app = EVALUATED_APP).status() == 200)

        val result = evaluate(flag, "member-b")

        assertEquals("""{"key":"$flag","value":false,"reason":"DEFAULT","variant":"off"}""", result.text())
    }
}
