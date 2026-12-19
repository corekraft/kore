package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.RepeatedTest
import org.junit.jupiter.api.RepetitionInfo
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.UUID

@TestPropertySource(properties = ["flag-service.environment=local"])
class TestUserTest : ApiTest() {
    @Test
    fun `refuses a test user whose end time is 61 minutes away with TEST_USER_END_TOO_LONG and stores nothing`() {
        declareFlag("screen")

        val endsAt = clock.instant().truncatedTo(ChronoUnit.SECONDS).plus(Duration.ofMinutes(61))
        val result = nameUserWithField("screen", endsAt.toString(), "true")

        assertEquals(422, result.status())
        assertEquals("TEST_USER_END_TOO_LONG", result.code())
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    @RepeatedTest(50)
    fun `accepts a test user whose end time is just under 60 minutes away and stores it as a test user`(info: RepetitionInfo) {
        declareFlag("screen")
        clock.advance(Duration.ofNanos(info.currentRepetition * 19_999L))

        val endsAt = clock.instant().truncatedTo(ChronoUnit.SECONDS).plus(Duration.ofMinutes(60)).minusSeconds(1)
        val result = nameUserWithField("screen", endsAt.toString(), "true")

        assertEquals(200, result.status())
        assertEquals(
            true,
            jdbc.sql("SELECT is_test_user FROM audiences WHERE app = :app").param("app", app).query(Boolean::class.java).single(),
        )
    }

    @Test
    fun `an entry with no is_test_user field behaves as before, with the flag false`() {
        declareFlag("screen")

        val result = nameUserWithField("screen", clock.instant().plus(Duration.ofMinutes(61)).toString(), null)

        assertEquals(200, result.status())
        assertEquals(
            false,
            jdbc.sql("SELECT is_test_user FROM audiences WHERE app = :app").param("app", app).query(Boolean::class.java).single(),
        )
    }

    @Test
    fun `refuses an is_test_user that is not true or false with FIELD_INVALID and stores nothing`() {
        declareFlag("screen")

        val result = nameUserWithField("screen", clock.instant().plus(Duration.ofMinutes(30)).toString(), "\"yes\"")

        assertEquals(400, result.status())
        assertEquals("FIELD_INVALID", result.code())
        assertEquals(0, jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single())
    }

    private fun nameUserWithField(flag: String, endsAt: String, isTestUser: String?): MvcResult {
        val field = if (isTestUser == null) "" else ""","is_test_user":$isTestUser"""
        return request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":1,"reason":"name the test user of the proof","user":"user-test","ends_at":"$endsAt"$field}""",
            "test-user-${UUID.randomUUID()}",
        )
    }
}
