package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class DeclareFlagTest : ApiTest() {
    private val declaration =
        """{"kind":"staged","source":"service","reason":"declare the flag from the release manifest","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"sha256:aaa"}"""

    @Test
    fun `declare creates a flag at stage 0 and writes who, when, why and the proof`() {
        val result =
            request("PUT", "/api/v1/apps/$app/flags/new-screen", PLATFORM, declaration, "declare-1")

        assertEquals(201, result.status())
        assertEquals(
            """{"app":"$app","flag":"new-screen","kind":"staged","source":"service","stage":0,"revision":1,"digest":"sha256:aaa","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01"}""",
            result.text(),
        )
        val change =
            jdbc.sql("SELECT kind, actor, role, reason, proof, at IS NOT NULL AS has_time, to_stage FROM changes WHERE app = :app")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString("kind"), rs.getString("actor"), rs.getString("role"), rs.getString("reason"), rs.getString("proof"), rs.getBoolean("has_time"), rs.getInt("to_stage")) }
                .single()
        assertEquals(listOf("declare", "platform-agent-test", "platform-agent", "declare the flag from the release manifest", null, true, 0), change)
    }

    private fun changeCount() =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun flagCount() =
        jdbc.sql("SELECT count(*) FROM flags WHERE app = :app").param("app", app).query(Int::class.java).single()

    @Test
    fun `the same key and body replay the stored result and write no second change`() {
        val first = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration, "k1")
        val second = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration, "k1")

        assertEquals(201, second.status())
        assertEquals(first.text(), second.text())
        assertEquals("true", second.response.getHeader("Idempotent-Replayed"))
        assertEquals(1, changeCount())
    }

    @Test
    fun `the same key with another body gives 409 IDEMPOTENCY_CONFLICT`() {
        request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration, "k1")
        val other = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("sha256:aaa", "sha256:bbb"), "k1")

        assertEquals(409, other.status())
        assertEquals(
            """{"code":"IDEMPOTENCY_CONFLICT","message":"The Idempotency-Key k1 was used with another body. Send a new key for a new request.","retry":false,"detail":{"idempotency_key":"k1"}}""",
            other.text(),
        )
    }

    @Test
    fun `a write without an Idempotency-Key is refused and changes nothing`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration)

        assertEquals(400, result.status())
        assertEquals(
            """{"code":"IDEMPOTENCY_KEY_REQUIRED","message":"Send the header Idempotency-Key on a write.","retry":false,"detail":{}}""",
            result.text(),
        )
        assertEquals(0, flagCount())
        assertEquals(0, changeCount())
    }

    @Test
    fun `a call with no key or an unknown key is refused with 401`() {
        assertEquals(401, request("PUT", "/api/v1/apps/$app/flags/a", null, declaration, "k1").status())
        val unknown = request("PUT", "/api/v1/apps/$app/flags/a", "not-a-key", declaration, "k1")
        assertEquals(401, unknown.status())
        assertEquals("KEY_UNKNOWN", Regex("\"code\":\"([A-Z_]+)\"").find(unknown.text())!!.groupValues[1])
        assertEquals(0, flagCount())
    }

    @Test
    fun `a header never grants a role`() {
        val result =
            mockMvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/apps/$app/flags/a")
                    .header("Authorization", "Bearer $LANE").header("X-Role", "platform-agent").header("Idempotency-Key", "k1")
                    .contentType("application/json").content(declaration),
            ).andReturn()

        assertEquals(403, result.status())
        assertEquals(0, flagCount())
    }

    @Test
    fun `only the platform agent declares`() {
        listOf(LANE, OPERATOR, APP_KEY).forEach {
            assertEquals(403, request("PUT", "/api/v1/apps/$app/flags/a", it, declaration, "k-$it").status())
        }
        assertEquals(0, flagCount())
    }

    @Test
    fun `a flag whose source says file is stored as a copy that does not serve`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("\"service\"", "\"file\""), "k1")

        assertEquals(201, result.status())
        assertEquals(
            """{"app":"$app","flag":"a","kind":"staged","source":"file","stage":0,"revision":1,"digest":"sha256:aaa","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01"}""",
            result.text(),
        )
    }

    @Test
    fun `a declaration with no source is stored as a copy that does not serve`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("\"source\":\"service\",", ""), "k1")

        assertEquals(201, result.status())
        assertEquals("file", jdbc.sql("SELECT source FROM flags WHERE app = :app").param("app", app).query(String::class.java).single())
    }

    @Test
    fun `a source other than file or service is refused`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("\"service\"", "\"cloud\""), "k1")

        assertEquals(400, result.status())
        assertEquals(0, flagCount())
    }

    @Test
    fun `missing or bad data refuses the call and keeps the last good state`() {
        request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration, "k1")
        val missing = request("PUT", "/api/v1/apps/$app/flags/b", PLATFORM, declaration.replace("\"owner\":\"undercurrent-lead\",", ""), "k2")
        val badDate = request("PUT", "/api/v1/apps/$app/flags/c", PLATFORM, declaration.replace("2099-01-01", "next week"), "k3")
        val notJson = request("PUT", "/api/v1/apps/$app/flags/d", PLATFORM, "{", "k4")

        assertEquals(listOf(400, 400, 400), listOf(missing.status(), badDate.status(), notJson.status()))
        assertEquals(1, flagCount())
        assertEquals(1, changeCount())
    }

    @Test
    fun `declaring a flag that exists is refused and leaves it as it was`() {
        request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration, "k1")
        val again = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("sha256:aaa", "sha256:bbb"), "k2")

        assertEquals(409, again.status())
        assertEquals("FLAG_EXISTS", Regex("\"code\":\"([A-Z_]+)\"").find(again.text())!!.groupValues[1])
        assertEquals("sha256:aaa", jdbc.sql("SELECT digest FROM flags WHERE app = :app").param("app", app).query(String::class.java).single())
    }

    @Test
    fun `declare of a boolean flag creates stage 0 at revision 1 and writes a declare change to stage 0`() {
        val result = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("\"staged\"", "\"boolean\""), "k1")

        assertEquals(201, result.status(), result.text())
        assertEquals(
            """{"app":"$app","flag":"a","kind":"boolean","source":"service","stage":0,"revision":1,"digest":"sha256:aaa","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01"}""",
            result.text(),
        )
        val change =
            jdbc.sql("SELECT kind, to_stage FROM changes WHERE app = :app")
                .param("app", app)
                .query { rs, _ -> listOf(rs.getString("kind"), rs.getInt("to_stage")) }
                .single()
        assertEquals(listOf("declare", 0), change)
    }

    @Test
    fun `a kind other than staged or boolean is refused with FIELD_INVALID and stores nothing`() {
        listOf("canary", "other").forEach { kind ->
            val result = request("PUT", "/api/v1/apps/$app/flags/$kind", PLATFORM, declaration.replace("\"staged\"", "\"$kind\""), "k-$kind")

            assertEquals(400, result.status(), result.text())
            assertEquals("FIELD_INVALID", result.code())
            assertEquals(
                "The field \"kind\" must be \"staged\" or \"boolean\". Send staged for a flag with an audience and stages 1 to 4, or boolean for a flag that is on or off for all users.",
                result.json().path("message").stringValue(),
            )
        }
        assertEquals(0, flagCount())
        assertEquals(0, changeCount())
    }

    @Test
    fun `the same key and body replay the stored result of a boolean declare`() {
        val boolean = declaration.replace("\"staged\"", "\"boolean\"")
        val first = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, boolean, "k1")
        val second = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, boolean, "k1")

        assertEquals(201, first.status(), first.text())
        assertEquals(201, second.status())
        assertEquals(first.text(), second.text())
        assertEquals("true", second.response.getHeader("Idempotent-Replayed"))
        assertEquals(1, changeCount())
    }

    @Test
    fun `a declare without a reason is refused with REASON_REQUIRED and changes nothing`() {
        val missing = request("PUT", "/api/v1/apps/$app/flags/a", PLATFORM, declaration.replace("\"reason\":\"declare the flag from the release manifest\",", ""), "k1")
        val blank = request("PUT", "/api/v1/apps/$app/flags/b", PLATFORM, declaration.replace("declare the flag from the release manifest", " "), "k2")

        assertEquals(listOf(422, 422), listOf(missing.status(), blank.status()))
        assertEquals(
            """{"code":"REASON_REQUIRED","message":"Every change needs a reason. Send the text field \"reason\".","retry":false,"detail":{}}""",
            missing.text(),
        )
        assertEquals(0, flagCount())
        assertEquals(0, changeCount())
    }
}
