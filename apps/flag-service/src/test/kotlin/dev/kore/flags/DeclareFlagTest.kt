package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class DeclareFlagTest : ApiTest() {
    private val declaration =
        """{"kind":"staged","source":"service","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"sha256:aaa"}"""

    @Test
    fun `declare creates a flag at stage 0 and writes who, when, why and the proof`() {
        val result =
            request("PUT", "/api/v1/apps/$app/flags/new-screen", PLATFORM, declaration, "declare-1")

        assertEquals(201, result.status())
        assertEquals(
            """{"app":"$app","flag":"new-screen","kind":"staged","stage":0,"revision":1,"digest":"sha256:aaa","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01"}""",
            result.text(),
        )
        val change =
            jdbc.sql("SELECT kind, actor, role, reason, proof::text AS proof, at IS NOT NULL AS has_time, to_stage FROM changes WHERE app = :app")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString("kind"), rs.getString("actor"), rs.getString("role"), rs.getString("reason"), rs.getString("proof"), rs.getBoolean("has_time"), rs.getInt("to_stage")) }
                .single()
        assertEquals(listOf("declare", "platform-agent-test", "platform-agent", "declared from the release manifest", null, true, 0), change)
    }
}
