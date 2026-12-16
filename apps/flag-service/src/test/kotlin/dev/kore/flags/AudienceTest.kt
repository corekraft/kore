package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.time.Duration
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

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
}
