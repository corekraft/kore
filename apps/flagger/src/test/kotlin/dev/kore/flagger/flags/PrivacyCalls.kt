package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import java.time.Instant
import java.util.UUID

data class PrivacyCall(
    val name: String,
    val method: String,
    val path: String,
    val key: String,
    val body: String?,
    val idempotencyKey: String?,
    val status: Int = 200,
)

data class PrivacySubjects(
    val named: String,
    val user: String,
    val testUser: String,
    val memberOne: String,
    val memberTwo: String,
    val refused: String,
) {
    val byRole: Map<String, String>
        get() =
            mapOf(
                "named user" to named,
                "user" to user,
                "test user" to testUser,
                "group member one" to memberOne,
                "group member two" to memberTwo,
                "refused user" to refused,
            )

    companion object {
        fun fresh(): PrivacySubjects {
            val probe = UUID.randomUUID().toString().take(8)
            fun part(role: String): String = listOf("subject", role, probe).joinToString("-")
            return PrivacySubjects(
                part("named"),
                part("user"),
                part("test-user"),
                part("member-one"),
                part("member-two"),
                part("refused"),
            )
        }
    }
}

class PrivacyCalls(
    private val app: String,
    private val flag: String,
    private val now: Instant,
    private val subjects: PrivacySubjects,
) {
    private val endsAt = now.plusSeconds(3_600).toString()
    private val testUserEndsAt = now.plusSeconds(1_800).toString()
    private val audience = "/api/v1/apps/$app/flags/$flag/audience"

    fun firstNaming(): PrivacyCall = naming("first naming of the user", 1, subjects.named, endsAt, "naming-first-$flag")

    fun afterFirstNaming(undoChangeId: Long): List<PrivacyCall> =
        listOf(
            PrivacyCall(
                "undo of the first naming", "POST", "/api/v1/apps/$app/flags/$flag/undo", ApiTest.PLATFORM,
                """{"base_revision":2,"change_id":$undoChangeId,"reason":"the signal went red after the change"}""",
                "undo-$flag",
            ),
            naming("naming of the user", 3, subjects.user, endsAt, "naming-user-$flag"),
            naming("naming of the test user", 4, subjects.testUser, testUserEndsAt, "naming-test-$flag", testUser = true),
            group(5),
            firstNaming().copy(name = "replay of the first naming"),
            naming("stale base revision", 1, subjects.user, endsAt, "naming-stale-$flag"),
            naming("same key, another user", 3, subjects.memberOne, endsAt, "naming-user-$flag"),
            naming("ends_at that is not a time", 6, subjects.refused, "not a time", "naming-time-$flag"),
        ) + evaluations() + reads()

    fun rolloutWrites(): List<PrivacyCall> {
        val since = now.toString()
        val reason = "the hold of the privacy proof of $flag"
        return listOf(
            PrivacyCall(
                "stage record of the flag", "POST", "/api/v1/apps/$app/flags/$flag/stage-records", ApiTest.PLATFORM,
                """{"stage":0,"digest":"sha256:aaa","verdict":"confirmed","source":"live-run","reference":"run-$flag","treated_users":40,"treated_bad_users":0,"control_users":38,"control_bad_users":1,"reason":"record the stage 0 proof of the privacy run","evaluation_errors":[]}""",
                "stage-record-$flag",
                status = 201,
            ),
            PrivacyCall(
                "hold of every app", "PUT", "/api/v1/hold-all", ApiTest.HOLD_MIRROR,
                """{"standing":true,"since":"$since","reason":"$reason"}""", "hold-on-$flag",
            ),
            PrivacyCall(
                "release of every hold", "PUT", "/api/v1/hold-all", ApiTest.HOLD_MIRROR,
                """{"standing":false,"since":"$since","reason":"$reason"}""", "hold-off-$flag",
            ),
        )
    }

    private fun naming(
        name: String,
        revision: Long,
        user: String,
        endsAt: String,
        idempotencyKey: String,
        testUser: Boolean = false,
    ): PrivacyCall {
        val testUserField = if (testUser) ",\"is_test_user\":true" else ""
        return PrivacyCall(
            name, "PUT", audience, ApiTest.PLATFORM,
            """{"base_revision":$revision,"reason":"name the user of the privacy proof","user":"$user","ends_at":"$endsAt"$testUserField}""",
            idempotencyKey,
        )
    }

    private fun group(revision: Long): PrivacyCall {
        val members =
            listOf(subjects.memberOne, subjects.memberTwo).joinToString(",") { """{"user":"$it","ends_at":"$endsAt"}""" }
        return PrivacyCall(
            "naming of the group", "PUT", audience, ApiTest.PLATFORM,
            """{"base_revision":$revision,"reason":"name the beta group","group":"beta","members":[$members]}""",
            "naming-group-$flag",
        )
    }

    private fun evaluations(): List<PrivacyCall> =
        subjects.byRole.map { (role, subject) ->
            PrivacyCall(
                "evaluate of the $role", "POST", "/ofrep/v1/evaluate/flags/$flag", ApiTest.APP_KEY,
                """{"context":{"targetingKey":"$subject"}}""", null,
            )
        }

    private fun reads(): List<PrivacyCall> =
        listOf(
            PrivacyCall("read of the flag", "GET", "/api/v1/apps/$app/flags/$flag", ApiTest.OPERATOR, null, null),
            PrivacyCall("history of the flag", "GET", "/api/v1/apps/$app/flags/$flag/history", ApiTest.OPERATOR, null, null),
            PrivacyCall("list of the flags", "GET", "/api/v1/apps/$app/flags", ApiTest.OPERATOR, null, null),
        )
}
