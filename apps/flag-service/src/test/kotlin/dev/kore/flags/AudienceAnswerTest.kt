package dev.kore.flags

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

        val keyedRef =
            HexFormat.of().formatHex(Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(USER_KEY.toByteArray(), "HmacSHA256")) }.doFinal("user-7f3a".toByteArray()))
        assertEquals(keyedRef, result.json().path("subject_ref").stringValue(""))
        assertFalse(result.text().contains("user-7f3a"))
    }
}
