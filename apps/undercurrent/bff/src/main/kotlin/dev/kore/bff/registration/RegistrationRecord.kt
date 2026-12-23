package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import java.security.MessageDigest
import java.util.HexFormat
import javax.sql.DataSource
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.JdbiException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val REGISTRATION_SOURCE = "registration"
private const val DIGEST_CHARS = 16

private const val INSERT_SUBJECT =
    "INSERT INTO subject (subjectKey) VALUES (:subjectKey) ON CONFLICT (subjectKey) DO NOTHING"

private const val INSERT_REPORT =
    "INSERT INTO record (subjectKey, kind, body, schemaVersion, observedAt, source, " +
        "sourceVersion, supersedesId) VALUES (:subjectKey, :kind, CAST(:body AS JSONB), " +
        ":schemaVersion, CAST(:observedAt AS TIMESTAMPTZ), :source, :sourceVersion, " +
        "(SELECT MAX(recordId) FROM record WHERE subjectKey = :subjectKey)) " +
        "ON CONFLICT (subjectKey, source, sourceVersion, observedAt) DO NOTHING"

private val RECORD_MAPPER = JsonMapper.builder().build()

internal fun registrationSubjectKey(report: JsonNode): String =
    "registration/" + report.get("kind").asString() + "/" + report.get("product").asString()

internal fun registrationSourceVersion(report: JsonNode): String {
    val body = RECORD_MAPPER.writeValueAsString(report).toByteArray(Charsets.UTF_8)
    val digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body))
    return report.get("schemaVersion").asInt().toString() + "-" + digest.take(DIGEST_CHARS)
}

class RegistrationRecordAppender(dataSource: DataSource) : RegistrationAppender {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    override fun append(report: JsonNode): AppendResult {
        val subjectKey = registrationSubjectKey(report)
        return try {
            jdbi.useTransaction<RuntimeException> { handle ->
                handle.createUpdate(INSERT_SUBJECT).bind("subjectKey", subjectKey).execute()
                handle
                    .createUpdate(INSERT_REPORT)
                    .bind("subjectKey", subjectKey)
                    .bind("kind", report.get("kind").asString())
                    .bind("body", RECORD_MAPPER.writeValueAsString(report))
                    .bind("schemaVersion", report.get("schemaVersion").asLong())
                    .bind("observedAt", report.get("observedAt").asString())
                    .bind("source", REGISTRATION_SOURCE)
                    .bind("sourceVersion", registrationSourceVersion(report))
                    .execute()
            }
            AppendResult.Appended
        } catch (_: JdbiException) {
            AppendResult.Unavailable(REGISTRATION_DATABASE_DOWN)
        }
    }
}
