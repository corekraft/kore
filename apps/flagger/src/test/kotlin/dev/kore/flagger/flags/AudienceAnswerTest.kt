package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class AudienceAnswerTest : ApiTest() {
    @Test
    fun `the answer of the audience call holds the id of the new row of changes`() {
        declareFlag("screen")

        val result = nameUser("screen", "user-7f3a", 1)

        assertEquals(200, result.status())
        val rowId = jdbc.sql("SELECT id FROM changes WHERE app = :app AND kind = 'audience'").param("app", app).query(Long::class.java).single()
        assertEquals(rowId, result.json().path("change_id").asLong())
    }

    @Test
    fun `the answer of the audience call holds the subject_ref of the user and no raw subject`() {
        declareFlag("screen")

        val result = nameUser("screen", "user-7f3a", 1)

        assertEquals(keyedRef("user-7f3a"), result.json().path("subject_ref").stringValue(""))
        assertFalse(result.text().contains("user-7f3a"))
    }

    @Test
    fun `the stored answer of the audience call holds no full subject_ref`() {
        declareFlag("screen")

        nameUser("screen", "user-7f3a", 1)

        val stored = jdbc.sql("SELECT response FROM changes WHERE app = :app AND kind = 'audience'").param("app", app).query(String::class.java).single()
        assertFalse(stored.contains(keyedRef("user-7f3a")))
    }

    @Test
    fun `a replay of the audience call answers the same change id and the same subject_ref`() {
        declareFlag("screen")
        val endsAt = clock.instant().plusSeconds(3600).toString()
        fun call() =
            request("PUT", "/api/v1/apps/$app/flags/screen/audience", PLATFORM, """{"base_revision":1,"reason":"r","user":"user-7f3a","ends_at":"$endsAt"}""", "replay-key")

        val first = call()
        val replay = call()

        assertEquals("true", replay.response.getHeader("Idempotent-Replayed"))
        assertEquals(first.json().path("change_id").asLong(), replay.json().path("change_id").asLong())
        assertEquals(keyedRef("user-7f3a"), replay.json().path("subject_ref").stringValue(""))
    }

    private fun keyedRef(user: String): String =
        HexFormat.of().formatHex(Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }.doFinal(user.toByteArray()))
}
