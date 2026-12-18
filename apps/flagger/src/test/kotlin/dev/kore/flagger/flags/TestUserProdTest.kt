package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.UUID

class TestUserProdTest : ApiTest() {
    @Test
    fun `refuses a test user in production with TEST_USER_IN_PROD and stores no audience, change or revision`() {
        declareFlag("screen")
        val changesBefore = changeCount()
        val revisionBefore = revision("screen")

        val result = nameUserWithField("screen", endsAtInThirtyMinutes(), "true")

        assertEquals(422, result.status())
        assertEquals("TEST_USER_IN_PROD", result.code())
        assertEquals(0, audienceCount())
        assertEquals(changesBefore, changeCount())
        assertEquals(revisionBefore, revision("screen"))
    }

    @Test
    fun `accepts an audience without is_test_user in production and stores it as no test user`() {
        declareFlag("screen")

        val result = nameUserWithField("screen", endsAtInThirtyMinutes(), null)

        assertEquals(200, result.status())
        assertEquals(
            false,
            jdbc.sql("SELECT is_test_user FROM audiences WHERE app = :app").param("app", app).query(Boolean::class.java).single(),
        )
    }

    private fun endsAtInThirtyMinutes(): String = clock.instant().plus(Duration.ofMinutes(30)).truncatedTo(ChronoUnit.SECONDS).toString()

    private fun audienceCount(): Int = jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun changeCount(): Int = jdbc.sql("SELECT count(*) FROM changes WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun revision(flag: String): Long =
        jdbc.sql("SELECT revision FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Long::class.java).single()

    private fun nameUserWithField(flag: String, endsAt: String, isTestUser: String?): MvcResult {
        val field = if (isTestUser == null) "" else ""","is_test_user":$isTestUser"""
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":1,"reason":"name the test user of the proof","user":"user-test","ends_at":"$endsAt"$field}""",
            "test-user-${UUID.randomUUID()}",
        )
    }
}
