package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.cockpit.LOCK_SUBJECT
import dev.kore.bff.cockpit.SANDBOX_KEY_PREFIX
import dev.kore.bff.cockpit.SANDBOX_KIND
import java.security.MessageDigest
import java.sql.SQLException
import java.sql.SQLNonTransientConnectionException
import java.sql.SQLTransientConnectionException
import java.util.HexFormat
import javax.sql.DataSource
import org.jdbi.v3.core.Handle
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.JdbiException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val REGISTRATION_SOURCE = "registration"
private const val DIGEST_CHARS = 16
private const val CONNECTION_FAILURE_STATE = "08"

private const val INSERT_SUBJECT =
    "INSERT INTO subject (subjectKey) VALUES (:subjectKey) ON CONFLICT (subjectKey) DO NOTHING"

private const val NEWEST_REPORT =
    "SELECT recordId AS newest_id, observedAt > CAST(:observedAt AS TIMESTAMPTZ) AS newest_is_later " +
        "FROM record WHERE subjectKey = :subjectKey ORDER BY recordId DESC LIMIT 1"

private const val INSERT_REPORT =
    "INSERT INTO record (subjectKey, kind, body, schemaVersion, observedAt, source, " +
        "sourceVersion, supersedesId) VALUES (:subjectKey, :kind, CAST(:body AS JSONB), " +
        ":schemaVersion, CAST(:observedAt AS TIMESTAMPTZ), :source, :sourceVersion, " +
        ":supersedesId) ON CONFLICT (subjectKey, source, sourceVersion, observedAt) DO NOTHING"

private val RECORD_MAPPER = JsonMapper.builder().build()

internal fun registrationSubjectKey(report: JsonNode): String {
    val kind = report.get("kind").asString()
    val product = report.get("product").asString()
    return if (kind == SANDBOX_KIND) {
        "$SANDBOX_KEY_PREFIX$product/" + report.get("sandbox").asString()
    } else {
        "registration/$kind/$product"
    }
}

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
                appendReport(handle, subjectKey, report)
            }
            AppendResult.Appended
        } catch (failure: JdbiException) {
            if (!failure.isConnectionFailure()) throw failure
            AppendResult.Unavailable(REGISTRATION_DATABASE_DOWN)
        }
    }

    private fun appendReport(
        handle: Handle,
        subjectKey: String,
        report: JsonNode,
    ) {
        val observedAt = report.get("observedAt").asString()
        handle.createUpdate(INSERT_SUBJECT).bind("subjectKey", subjectKey).execute()
        handle
            .createQuery(LOCK_SUBJECT)
            .bind("subjectKey", subjectKey)
            .mapTo(String::class.java)
            .one()
        val newest =
            handle
                .createQuery(NEWEST_REPORT)
                .bind("subjectKey", subjectKey)
                .bind("observedAt", observedAt)
                .mapToMap()
                .findOne()
                .orElse(null)
        if (newest?.get("newest_is_later") == true) return
        handle
            .createUpdate(INSERT_REPORT)
            .bind("subjectKey", subjectKey)
            .bind("kind", report.get("kind").asString())
            .bind("body", RECORD_MAPPER.writeValueAsString(report))
            .bind("schemaVersion", report.get("schemaVersion").asLong())
            .bind("observedAt", observedAt)
            .bind("source", REGISTRATION_SOURCE)
            .bind("sourceVersion", registrationSourceVersion(report))
            .bindByType(
                "supersedesId",
                newest?.get("newest_id")?.let { (it as Number).toLong() },
                Long::class.javaObjectType,
            )
            .execute()
    }
}

private fun Throwable.isConnectionFailure(): Boolean =
    generateSequence(this) { it.cause }
        .any { cause ->
            cause is SQLTransientConnectionException ||
                cause is SQLNonTransientConnectionException ||
                (cause is SQLException &&
                    cause.sqlState?.startsWith(CONNECTION_FAILURE_STATE) == true)
        }
