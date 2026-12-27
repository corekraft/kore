package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.MvcResult
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.UUID

@TestPropertySource(properties = ["flag-service.environment=kore-nonprod"])
class TestUserNonprodTest : ApiTest() {
    @Test
    fun `accepts a test user in kore-nonprod and stores it as a test user`() {
        declareFlag("screen")

        val result = nameUserWithField("screen", clock.instant().plus(Duration.ofMinutes(30)).truncatedTo(ChronoUnit.SECONDS).toString(), "true")

        assertEquals(200, result.status())
        assertEquals(
            true,
            jdbc.sql("SELECT is_test_user FROM audiences WHERE app = :app").param("app", app).query(Boolean::class.java).single(),
        )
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
