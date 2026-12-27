package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import java.security.MessageDigest
import java.time.Duration
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@ExtendWith(OutputCaptureExtension::class)
class AudienceTest : ApiTest() {
    @Test
    fun `naming the user of stage 1 stores a keyed hash and no raw subject`() {
        declareFlag("screen")

        val result = nameUser("screen", "user-7f3a", 1)

        assertEquals(200, result.status())
        assertEquals(2, result.json().path("revision").asInt())
        assertEquals(1, result.json().path("audience_count").asInt())
        val expected =
            Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }.doFinal("user-7f3a".toByteArray())
        val stored = jdbc.sql("SELECT subject_ref FROM audiences WHERE app = :app").param("app", app).query { rs, _ -> rs.getBytes(1) }.single()
        assertArrayEquals(expected, stored)
        val everywhere =
            listOf("flags", "changes").map { table ->
                jdbc.sql("SELECT row_to_json(t)::text FROM $table t WHERE app = :app").param("app", app).query(String::class.java).list().joinToString()
            }.joinToString() + result.text()
        assertFalse(everywhere.contains("user-7f3a"))
    }

    @Test
    fun `a second name replaces the first, so stage 1 has one named user`() {
        declareFlag("screen")
        nameUser("screen", "user-a", 1)
        nameUser("screen", "user-b", 2)

        assertEquals(1, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `the end time must lie in the future and at most 30 days away`() {
        declareFlag("screen")
        val past = nameUser("screen", "user-a", 1, endsAt = clock.instant().minus(Duration.ofMinutes(1)).toString())
        val far = nameUser("screen", "user-a", 1, endsAt = clock.instant().plus(Duration.ofDays(31)).toString())

        assertEquals(listOf(422, 422), listOf(past.status(), far.status()))
        assertEquals(listOf("AUDIENCE_END_INVALID", "AUDIENCE_END_INVALID"), listOf(past.code(), far.code()))
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @Test
    fun `only the platform agent names an audience`() {
        declareFlag("screen")
        listOf(LANE, OPERATOR, APP_KEY).forEach {
            val result =
                request("PUT", "/api/v1/apps/$app/flags/screen/audience", it, """{"base_revision":1,"reason":"x","user":"u","ends_at":"${clock.instant().plusSeconds(60)}"}""", "k-$it")
            assertEquals(403, result.status())
        }
    }

    @Test
    fun `a stale base revision is refused with REVISION_MISMATCH and changes nothing`() {
        declareFlag("screen")

        val result = nameUser("screen", "user-a", 5)

        assertEquals(409, result.status())
        assertEquals("REVISION_MISMATCH", result.code())
        assertEquals(1, read("screen").json().path("revision").asInt())
    }

    @Test
    fun `a copy that does not serve takes no audience`() {
        declareFlag("screen", source = "file")

        val result = nameUser("screen", "user-a", 1)

        assertEquals(422, result.status())
        assertEquals("SOURCE_IS_FILE", result.code())
    }

    private fun sha256(text: String) = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

    @Test
    fun `the request hash of an audience call holds the keyed reference of the user and not an unkeyed hash of the raw user`() {
        declareFlag("screen")
        val body = """{"base_revision":1,"reason":"name the user of the first proof","user":"user-guess-1","ends_at":"${clock.instant().plusSeconds(3600)}"}"""
        request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, body, "audience-1")

        val stored = jdbc.sql("SELECT request_hash FROM changes WHERE app = :app AND kind = 'audience'").param("app", app).query(String::class.java).single()
        val ref = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }.doFinal("user-guess-1".toByteArray()).joinToString("") { "%02x".format(it) }
        val route = "PUT /apps/$app/flags/screen/audience\n"
        assertNotEquals(sha256(route + body), stored)
        assertEquals(sha256(route + body.replace("user-guess-1", ref)), stored.also { assertEquals(64, it.length) })
    }

    @Test
    fun `the same key with another user is an IDEMPOTENCY_CONFLICT, and the same key and user replay`() {
        declareFlag("screen")
        val endsAt = clock.instant().plusSeconds(3600).toString()
        fun call(user: String) =
            request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, """{"base_revision":1,"reason":"r","user":"$user","ends_at":"$endsAt"}""", "same-key")

        val first = call("user-a")
        val replay = call("user-a")
        val other = call("user-b")

        assertEquals(200, first.status())
        assertEquals("true", replay.response.getHeader("Idempotent-Replayed"))
        assertEquals(409, other.status())
        assertEquals("IDEMPOTENCY_CONFLICT", other.code())
    }

    @Test
    fun `no log line holds the raw user of an audience call`(output: CapturedOutput) {
        declareFlag("screen")
        nameUser("screen", "user-log-needle-5", 1)
        nameUser("screen", "user-log-needle-5", 99)
        nameUser("screen", "user-log-needle-5", 2, endsAt = clock.instant().minusSeconds(60).toString())

        assertFalse(output.all.contains("user-log-needle"))
    }

    @Test
    fun `an audience call without a reason is refused, and a reason is recorded with who and when`() {
        declareFlag("screen")
        val endsAt = clock.instant().plusSeconds(3600)
        val missing = request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, """{"base_revision":1,"user":"user-a","ends_at":"$endsAt"}""", "no-reason")
        val blank = request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, """{"base_revision":1,"reason":"  ","user":"user-a","ends_at":"$endsAt"}""", "blank-reason")

        assertEquals(listOf(422, 422), listOf(missing.status(), blank.status()))
        assertEquals(listOf("REASON_REQUIRED", "REASON_REQUIRED"), listOf(missing.code(), blank.code()))
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())

        nameUser("screen", "user-a", 1)
        val row =
            jdbc.sql("SELECT reason, actor, at IS NOT NULL FROM changes WHERE app = :app AND kind = 'audience'").param("app", app)
                .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getBoolean(3)) }.single()
        assertEquals(Triple("name the user of the first proof", "platform-agent-test", true), row)
    }
}
