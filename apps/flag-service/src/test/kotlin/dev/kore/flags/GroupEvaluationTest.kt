package dev.kore.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource
import java.time.Duration
import java.util.UUID

@TestPropertySource(properties = ["flag-service.group-audience-enabled=true"])
class GroupEvaluationTest : ApiTest() {
    private fun member(user: String) =
        """{"user":"$user","ends_at":"${clock.instant().plus(Duration.ofHours(1))}"}"""

    private fun nameGroup(flag: String, revision: Long) =
        request(
            "PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[${member("member-b")}]}""",
            "group-eval-${UUID.randomUUID()}",
        )

    @Test
    fun `with the group switch on, a member of a stored group reads on at stage 1 and a non-member reads off`() {
        val flag = "g-" + UUID.randomUUID().toString().take(8)
        declareFlag(flag, app = EVALUATED_APP)
        passTheStageMinimum()
        check(nameUser(flag, "user-a", 1, app = EVALUATED_APP).status() == 200)
        check(advance(flag, 2, app = EVALUATED_APP).status() == 200)
        check(nameGroup(flag, 3).status() == 200)

        val member = evaluate(flag, "member-b")
        val stranger = evaluate(flag, "stranger-c")

        assertEquals(true, member.json().path("value").asBoolean())
        assertEquals("TARGETING_MATCH", member.json().path("reason").stringValue())
        assertEquals(false, stranger.json().path("value").asBoolean())
        assertEquals("DEFAULT", stranger.json().path("reason").stringValue())
    }
}
