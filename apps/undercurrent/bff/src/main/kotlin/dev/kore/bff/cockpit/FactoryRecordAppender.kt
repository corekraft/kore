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

internal const val FACTORY_SOURCE = "cockpit-factory"
internal const val FACTORY_SUBJECT_KEY = "factory:main"

internal const val FACTORY_DATABASE_DOWN = "The records database is down. Post again in a minute."

private const val FACTORY_RECORDS_OFF =
    "The lanes flag is on and the records flag is off, so nothing is stored. " +
        "Turn on $RECORDS_FLAG."
private val FACTORY_MAPPER = JsonMapper.builder().build()

class FactoryRecordAppender(
    dataSource: DataSource,
    private val flags: FlagStates,
    private val now: () -> Instant = { Instant.now() },
) : FactoryAppender {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    override fun append(post: FactoryPost): AppendResult {
        if (RECORDS_FLAG !in flags.onNames()) return AppendResult.Unavailable(FACTORY_RECORDS_OFF)
        return try {
            jdbi.useTransaction<RuntimeException> { handle ->
                appendSubject(handle, post.json as ObjectNode)
                handle
                    .createUpdate(UPSERT_HEARTBEAT)
                    .bind("source", FACTORY_SUBJECT_KEY)
                    .bind("postedAt", now().toString())
                    .execute()
            }
            AppendResult.Appended
        } catch (_: JdbiException) {
            AppendResult.Unavailable(FACTORY_DATABASE_DOWN)
        }
    }

    private fun appendSubject(
        handle: Handle,
        body: ObjectNode,
    ) {
        handle.createUpdate(INSERT_SUBJECT).bind("subjectKey", FACTORY_SUBJECT_KEY).execute()
        handle
            .createQuery(LOCK_SUBJECT)
            .bind("subjectKey", FACTORY_SUBJECT_KEY)
            .mapTo(String::class.java)
            .one()
        val newest =
            handle
                .createQuery(NEWEST_RECORD)
                .bind("subjectKey", FACTORY_SUBJECT_KEY)
                .mapToMap()
                .findOne()
                .orElse(null)
        val unchanged =
            newest != null &&
                digestOf(withoutStamps(FACTORY_MAPPER.readTree(newest["newest_body"] as String))) ==
                    digestOf(withoutStamps(body))
        if (unchanged) return
        val postedVersion = body.get("schemaVersion").asLong()
        handle
            .createUpdate(INSERT_RECORD)
            .bind("subjectKey", FACTORY_SUBJECT_KEY)
            .bind("kind", SubjectKind.FACTORY.wire)
            .bind("body", FACTORY_MAPPER.writeValueAsString(body))
            .bind("schemaVersion", postedVersion)
            .bind("observedAt", body.get("observedAt").asString())
            .bind("source", FACTORY_SOURCE)
            .bind("sourceVersion", postedVersion.toString())
            .bindByType(
                "supersedesId",
                newest?.get("newest_id")?.let { (it as Number).toLong() },
                Long::class.javaObjectType,
            )
            .execute()
    }

    private fun withoutStamps(body: JsonNode): JsonNode =
        (body as ObjectNode).deepCopy().apply {
            remove("observedAt")
            (get("main") as? ObjectNode)?.remove("checkedAt")
        }
}
