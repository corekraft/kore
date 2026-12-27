package dev.kore.bff.cockpit

import dev.kore.bff.flags.FlagStates
import dev.kore.bff.records.SubjectKind
import java.time.Instant
import javax.sql.DataSource
import org.jdbi.v3.core.Handle
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.JdbiException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

internal const val LANE_SOURCE = "cockpit-lane"

internal const val LANE_DATABASE_DOWN = "The records database is down. Post again in a minute."

private const val LANE_RECORDS_OFF =
    "The lanes flag is on and the records flag is off, so nothing is stored. " +
        "Turn on $RECORDS_FLAG."
private val STAMPS = listOf("observedAt", "lastActivityAt")
private val LANE_MAPPER = JsonMapper.builder().build()

class LaneRecordAppender(
    dataSource: DataSource,
    private val flags: FlagStates,
    private val now: () -> Instant = { Instant.now() },
) : LaneAppender {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    override fun append(post: LanePost): AppendResult {
        if (RECORDS_FLAG !in flags.onNames()) return AppendResult.Unavailable(LANE_RECORDS_OFF)
        val name = post.json.get("name").asString()
        return try {
            jdbi.useTransaction<RuntimeException> { handle ->
                appendSubject(handle, "lane:$name", post.json as ObjectNode)
                handle
                    .createUpdate(UPSERT_HEARTBEAT)
                    .bind("source", "lane:$name")
                    .bind("postedAt", now().toString())
                    .execute()
            }
            AppendResult.Appended
        } catch (_: JdbiException) {
            AppendResult.Unavailable(LANE_DATABASE_DOWN)
        }
    }

    private fun appendSubject(
        handle: Handle,
        subjectKey: String,
        body: ObjectNode,
    ) {
        handle.createUpdate(INSERT_SUBJECT).bind("subjectKey", subjectKey).execute()
        handle
            .createQuery(LOCK_SUBJECT)
            .bind("subjectKey", subjectKey)
            .mapTo(String::class.java)
            .one()
        val newest =
            handle
                .createQuery(NEWEST_RECORD)
                .bind("subjectKey", subjectKey)
                .mapToMap()
                .findOne()
                .orElse(null)
        val unchanged =
            newest != null &&
                digestOf(withoutStamps(LANE_MAPPER.readTree(newest["newest_body"] as String))) ==
                    digestOf(withoutStamps(body))
        if (unchanged) return
        val postedVersion = body.get("schemaVersion").asLong()
        handle
            .createUpdate(INSERT_RECORD)
            .bind("subjectKey", subjectKey)
            .bind("kind", SubjectKind.LANE.wire)
            .bind("body", LANE_MAPPER.writeValueAsString(body))
            .bind("schemaVersion", postedVersion)
            .bind("observedAt", body.get("observedAt").asString())
            .bind("source", LANE_SOURCE)
            .bind("sourceVersion", postedVersion.toString())
            .bindByType(
                "supersedesId",
                newest?.get("newest_id")?.let { (it as Number).toLong() },
                Long::class.javaObjectType,
            )
            .execute()
    }

    private fun withoutStamps(body: JsonNode): JsonNode =
        (body as ObjectNode).deepCopy().apply { STAMPS.forEach { remove(it) } }
}
