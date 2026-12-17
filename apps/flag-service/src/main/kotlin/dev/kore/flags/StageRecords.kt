package dev.kore.flags

import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import tools.jackson.databind.JsonNode
import java.time.OffsetDateTime

data class StageRecord(
    val app: String,
    val flag: String,
    val stage: Int,
    val digest: String,
    val verdict: String,
    val treatedUsers: Int,
    val treatedBadUsers: Int,
    val controlUsers: Int,
    val controlBadUsers: Int,
) {
    fun view(id: Long, recordedAt: OffsetDateTime): Map<String, Any?> =
        linkedMapOf(
            "id" to id,
            "app" to app,
            "flag" to flag,
            "stage" to stage,
            "digest" to digest,
            "verdict" to verdict,
            "treated_users" to treatedUsers,
            "treated_bad_users" to treatedBadUsers,
            "control_users" to controlUsers,
            "control_bad_users" to controlBadUsers,
            "recorded_at" to recordedAt.toInstant().toString(),
        )

    companion object {
        val VERDICTS = listOf("confirmed", "refuted", "inconclusive")

        fun from(app: String, flag: String, body: JsonNode): StageRecord {
            val verdict = text(body, "verdict")
            if (verdict !in VERDICTS) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"verdict\" must be confirmed, refuted or inconclusive. Post one of these three verdicts.",
                    detail = mapOf("verdict" to verdict),
                )
            }
            val treatedUsers = count(body, "treated_users")
            val treatedBadUsers = count(body, "treated_bad_users")
            val controlUsers = count(body, "control_users")
            val controlBadUsers = count(body, "control_bad_users")
            refuseMoreBadThanUsers("treated_bad_users", treatedBadUsers, "treated_users", treatedUsers)
            refuseMoreBadThanUsers("control_bad_users", controlBadUsers, "control_users", controlUsers)
            return StageRecord(
                app = app,
                flag = flag,
                stage = count(body, "stage"),
                digest = text(body, "digest"),
                verdict = verdict,
                treatedUsers = treatedUsers,
                treatedBadUsers = treatedBadUsers,
                controlUsers = controlUsers,
                controlBadUsers = controlBadUsers,
            )
        }

        private fun text(body: JsonNode, field: String): String {
            val value =
                body.path(field).takeIf { it.isString }?.stringValue()
                    ?: throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the text field \"$field\".")
            if (value.isBlank()) {
                throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_INVALID", "The field \"$field\" must not be blank. Send the text of the $field.")
            }
            return value
        }

        private fun count(body: JsonNode, field: String): Int {
            val node = body.path(field)
            if (!node.isIntegralNumber) {
                throw ApiException(HttpStatus.BAD_REQUEST, "FIELD_MISSING", "The body needs the whole number \"$field\". Send it as a JSON integer.")
            }
            val value = node.asInt()
            if (value < 0) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"$field\" must be 0 or more. Send the count of users, not a negative number.",
                    detail = mapOf(field to value),
                )
            }
            return value
        }

        private fun refuseMoreBadThanUsers(badField: String, bad: Int, usersField: String, users: Int) {
            if (bad > users) {
                throw ApiException(
                    HttpStatus.BAD_REQUEST, "FIELD_INVALID",
                    "The field \"$badField\" is $bad, which is more than \"$usersField\" at $users. A bad count cannot exceed its user count.",
                    detail = mapOf(badField to bad, usersField to users),
                )
            }
        }
    }
}

@Component
class StageRecordStore(private val jdbc: JdbcClient) {
    fun insert(record: StageRecord, recordedAt: OffsetDateTime): Long =
        jdbc.sql(
            """
            INSERT INTO stage_records (app, flag, stage, digest, verdict, treated_users, treated_bad_users, control_users, control_bad_users, recorded_at)
            VALUES (:app, :flag, :stage, :digest, :verdict, :treatedUsers, :treatedBadUsers, :controlUsers, :controlBadUsers, :recordedAt)
            RETURNING id
            """.trimIndent(),
        )
            .param("app", record.app)
            .param("flag", record.flag)
            .param("stage", record.stage)
            .param("digest", record.digest)
            .param("verdict", record.verdict)
            .param("treatedUsers", record.treatedUsers)
            .param("treatedBadUsers", record.treatedBadUsers)
            .param("controlUsers", record.controlUsers)
            .param("controlBadUsers", record.controlBadUsers)
            .param("recordedAt", recordedAt)
            .query(Long::class.java)
            .single()
}
