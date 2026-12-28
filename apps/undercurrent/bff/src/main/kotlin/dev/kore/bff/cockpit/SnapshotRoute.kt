package dev.kore.bff.cockpit

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.records.SubjectKind
import dev.kore.bff.session.SessionStoreSettings
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import javax.sql.DataSource
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.mapper.RowMapper
import org.jdbi.v3.core.transaction.TransactionIsolationLevel
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.NullNode
import tools.jackson.databind.node.ObjectNode

internal const val SNAPSHOT_FLAG = "undercurrent.cockpit-snapshot"
internal const val FEATURE_FLAG = "undercurrent.cockpit-feature-cells"
internal const val SNAPSHOT_PATH = "/api/cockpit/snapshot"
internal const val LANE_SUBJECTS_FLAG = "undercurrent.cockpit-lane-subjects"
internal const val LANE_SUBJECT_KEY_PREFIX = "registration/lane/"
internal const val SANDBOXES_FLAG = "undercurrent.cockpit-sandboxes"

private val MAPPER: ObjectMapper = JsonMapper.builder().build()
private val PLAN_FIELDS = listOf("service", "purpose", "source")
private val STEP_FIELDS =
    listOf("alias", "title", "state", "blockedCause", "replaces", "link", "proofLink")
private val STRIP_FIELDS = listOf("date", "upMinutes", "downMinutes")
private const val STRIP_DAYS = 14

private const val LATEST_RECORDS =
    "SELECT DISTINCT ON (subjectKey) recordId, subjectKey, kind, CAST(body AS TEXT) AS body, " +
        "observedAt FROM record ORDER BY subjectKey, recordId DESC"

private const val LAST_POST = "SELECT lastPostAt FROM heartbeat WHERE source = :source"

private const val BLOCK_POSTS =
    "SELECT source, lastPostAt FROM heartbeat " +
        "WHERE source LIKE '$LANE_SOURCE_PREFIX%' OR source = '$FACTORY_SUBJECT_KEY'"

data class LatestRecord(
    val recordId: Long,
    val subjectKey: String,
    val kind: String,
    val body: JsonNode,
    val observedAt: Instant,
)

data class Latest(
    val records: List<LatestRecord>,
    val lastPostAt: Instant?,
    val blockHeartbeats: Map<String, Instant> = emptyMap(),
)

internal fun asOf(
    record: LatestRecord,
    heartbeats: Map<String, Instant>,
): Instant = heartbeats[record.subjectKey] ?: record.observedAt

interface LatestView {
    fun read(): Latest
}

class JdbcLatestView(dataSource: DataSource) : LatestView {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    override fun read(): Latest =
        jdbi.inTransaction<Latest, RuntimeException>(TransactionIsolationLevel.REPEATABLE_READ) {
            handle ->
            Latest(
                handle.createQuery(LATEST_RECORDS).map(RowMapper { rs, _ -> latestOf(rs) }).list(),
                handle
                    .createQuery(LAST_POST)
                    .bind("source", COCKPIT_SOURCE)
                    .map(
                        RowMapper { rs, _ ->
                            rs.getObject(1, OffsetDateTime::class.java).toInstant()
                        }
                    )
                    .findOne()
                    .orElse(null),
                handle
                    .createQuery(BLOCK_POSTS)
                    .map(
                        RowMapper { rs, _ ->
                            rs.getString(1) to
                                rs.getObject(2, OffsetDateTime::class.java).toInstant()
                        }
                    )
                    .list()
                    .toMap(),
            )
        }

    private fun latestOf(rs: ResultSet): LatestRecord =
        LatestRecord(
            recordId = rs.getLong("recordId"),
            subjectKey = rs.getString("subjectKey"),
            kind = rs.getString("kind"),
            body = MAPPER.readTree(rs.getString("body")),
            observedAt = rs.getObject("observedAt", OffsetDateTime::class.java).toInstant(),
        )
}

private object FeatureBuilder {
    fun byService(records: List<LatestRecord>): Map<String, List<ObjectNode>> {
        val activations =
            records
                .filter { it.kind == SubjectKind.ACTIVATION.wire }
                .groupBy {
                    it.body.path("service").asString() to it.body.path("feature").asString()
                }
        return records
            .filter { it.kind == SubjectKind.FLAG.wire }
            .mapNotNull { flag ->
                val service = flag.subjectKey.substringBefore(':')
                val name = flag.body.path("name").asString()
                feature(flag, name, activations[service to name].orEmpty())?.let { service to it }
            }
            .groupBy({ it.first }, { it.second })
    }

    private fun feature(
        flag: LatestRecord,
        name: String,
        rows: List<LatestRecord>,
    ): ObjectNode? {
        if (rows.isEmpty() || name.isEmpty()) return null
        val newest =
            rows
                .groupBy { it.body.path("env").asString() }
                .toSortedMap()
                .mapValues { (_, envRows) ->
                    envRows.maxWith(
                        compareBy<LatestRecord> { it.observedAt }.thenBy { it.recordId }
                    )
                }
        return MAPPER.createObjectNode().apply {
            put("name", name)
            set("group", flag.body.get("group") ?: NullNode.instance)
            set(
                "cells",
                MAPPER.createObjectNode().apply {
                    newest.forEach { (env, row) -> set(env, cell(row.body)) }
                },
            )
            put("asOf", (newest.values + flag).maxOf { it.observedAt }.toString())
            put("subjectKey", flag.subjectKey)
            set("lastChange", flag.body.get("lastChange") ?: NullNode.instance)
            set("aliases", flag.body.get("aliases") ?: MAPPER.createArrayNode())
        }
    }

    private fun cell(body: JsonNode): ObjectNode =
        MAPPER.createObjectNode().apply {
            set("cell", body.get("cell") ?: NullNode.instance)
            set("since", body.get("since") ?: NullNode.instance)
            set("reason", body.get("reason") ?: NullNode.instance)
        }
}

object SnapshotBuilder {
    fun build(
        records: List<LatestRecord>,
        lastPostAt: Instant,
        featureCells: Boolean = false,
    ): ObjectNode =
        MAPPER.createObjectNode().apply {
            put("schemaVersion", 1)
            put("observedAt", lastPostAt.toString())
            put("generatedAt", records.maxOf { it.observedAt }.toString())
            set(
                "services",
                services(records, lastPostAt, featureCells),
            )
            set("plans", plans(records))
            putArray("changes")
            mandates(records)?.let { set("mandates", it) }
            products(records)?.let { set("products", it) }
        }

    private fun mandates(records: List<LatestRecord>): JsonNode? =
        records.firstOrNull { it.kind == SubjectKind.MANDATES.wire }?.body?.get("mandates")

    private fun products(records: List<LatestRecord>): JsonNode? {
        val bodies = records.filter { it.kind == SubjectKind.PRODUCT.wire }.map { it.body }
        if (bodies.isEmpty()) return null
        return MAPPER.createArrayNode().apply {
            bodies.sortedBy { it.get("slug").asString() }.forEach { add(it) }
        }
    }

    private fun services(
        records: List<LatestRecord>,
        lastPostAt: Instant,
        featureCells: Boolean,
    ): JsonNode {
        val ideas =
            records
                .filter { it.kind == SubjectKind.IDEA.wire }
                .groupBy { it.subjectKey.substringBefore(':') }
        val planned =
            records
                .filter { it.kind == SubjectKind.PLAN.wire }
                .map { it.body.path("service").asString() }
        val uptimes =
            records
                .filter { it.kind == SubjectKind.UPTIMEDAY.wire }
                .groupBy { it.body.path("service").asString() }
        val features = if (featureCells) FeatureBuilder.byService(records) else emptyMap()
        val domains =
            records
                .filter { it.kind == SubjectKind.SERVICE.wire }
                .associate { it.body.path("name").asString() to it.body.get("domain") }
        return MAPPER.createArrayNode().apply {
            (ideas.keys + planned + features.keys).toSortedSet().forEach { name ->
                add(
                    MAPPER.createObjectNode().apply {
                        put("name", name)
                        if (name in domains) {
                            set("domain", domains.getValue(name) ?: NullNode.instance)
                        }
                        set(
                            "ideas",
                            MAPPER.createArrayNode().apply {
                                ideas[name].orEmpty().forEach { add(withAsOf(it.body, lastPostAt)) }
                            },
                        )
                        set(
                            "features",
                            MAPPER.createArrayNode().apply {
                                features[name].orEmpty().forEach { add(it) }
                            },
                        )
                        set("uptime", uptime(uptimes[name].orEmpty()))
                    }
                )
            }
        }
    }

    private fun uptime(days: List<LatestRecord>): ObjectNode =
        MAPPER.createObjectNode().apply {
            days
                .groupBy { it.body.path("env").asString() }
                .toSortedMap()
                .forEach { (env, rows) ->
                    set(env, environment(rows))
                }
        }

    private fun environment(rows: List<LatestRecord>): ObjectNode {
        val newest = rows.maxWith(compareBy<LatestRecord> { it.observedAt }.thenBy { it.recordId })
        val strip =
            rows.sortedBy { it.body.path("date").asString() }.takeLast(STRIP_DAYS).map { it.body }
        return MAPPER.createObjectNode().apply {
            set("state", newest.body.get("state") ?: NullNode.instance)
            set("lastRecord", newest.body.get("lastRecord") ?: NullNode.instance)
            set(
                "strip",
                MAPPER.createArrayNode().apply { strip.forEach { add(stripDay(it)) } },
            )
            set("worstDay", worstDay(strip))
            set("deploys", newest.body.get("deploys") ?: NullNode.instance)
            put("asOf", newest.observedAt.toString())
        }
    }

    private fun stripDay(day: JsonNode): ObjectNode =
        MAPPER.createObjectNode().apply {
            STRIP_FIELDS.forEach { set(it, day.get(it) ?: NullNode.instance) }
        }

    private fun worstDay(strip: List<JsonNode>): JsonNode {
        val worst =
            strip
                .filter { it.get("downMinutes")?.isInt == true }
                .maxByOrNull { it.get("downMinutes").intValue() }
        return if (worst == null || worst.get("downMinutes").intValue() == 0) {
            NullNode.instance
        } else {
            MAPPER.createObjectNode().apply {
                set("date", worst.get("date") ?: NullNode.instance)
                set("downMinutes", worst.get("downMinutes"))
            }
        }
    }

    private fun withAsOf(
        idea: JsonNode,
        lastPostAt: Instant,
    ): JsonNode = (idea as ObjectNode).deepCopy().put("asOf", lastPostAt.toString())

    private fun plans(records: List<LatestRecord>): JsonNode =
        MAPPER.createArrayNode().apply {
            val steps =
                records
                    .filter { it.kind == SubjectKind.PLANSTEP.wire }
                    .associateBy { it.subjectKey }
            records
                .filter { it.kind == SubjectKind.PLAN.wire }
                .forEach { plan ->
                    add(
                        MAPPER.createObjectNode().apply {
                            PLAN_FIELDS.forEach { set(it, plan.body.path(it)) }
                            set(
                                "steps",
                                MAPPER.createArrayNode().apply {
                                    plan.body
                                        .path("stepKeys")
                                        .mapNotNull { steps[it.asString()] }
                                        .filter {
                                            it.body.path("planKey").asString() == plan.subjectKey
                                        }
                                        .forEach { add(step(it)) }
                                },
                            )
                        }
                    )
                }
        }

    private fun step(step: LatestRecord): ObjectNode =
        MAPPER.createObjectNode().apply {
            STEP_FIELDS.forEach { set(it, step.body.get(it) ?: NullNode.instance) }
            put("subjectKey", step.subjectKey)
            putNull("lastChange")
        }
}

@RestController
class SnapshotController(
    private val view: LatestView?,
    private val states: FlagStates,
    private val now: () -> Instant,
) {
    @Autowired
    constructor(view: LatestView?, states: FlagStates) : this(view, states, { Instant.now() })

    @GetMapping(SNAPSHOT_PATH)
    fun read(): ResponseEntity<JsonNode> =
        when {
            SNAPSHOT_FLAG !in states.onNames() -> ResponseEntity.notFound().build()
            view == null -> ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build()
            else -> answerOf(view.read(), states.onNames())
        }

    private fun answerOf(
        latest: Latest,
        onFlags: Set<String>,
    ): ResponseEntity<JsonNode> {
        val byKind = latest.records.groupBy { it.kind }
        val records =
            latest.records.filterNot {
                it.kind == SubjectKind.LANE.wire ||
                    it.kind == SubjectKind.FACTORY.wire ||
                    it.kind == SANDBOX_KIND
            }
        val postedAt = latest.lastPostAt
        val handPostedLanes =
            byKind[SubjectKind.LANE.wire].orEmpty().filter {
                it.subjectKey.startsWith(LANE_SOURCE_PREFIX)
            }
        val storedLaneSubjects =
            latest.records.filter { it.subjectKey.startsWith(LANE_SUBJECT_KEY_PREFIX) }
        val cards =
            if (postedAt != null && PLATFORM_CARDS_FLAG in onFlags) {
                byKind[SubjectKind.PLATFORM_CARDS.wire].orEmpty().flatMap {
                    PlatformCards.servedOf(it, postedAt)
                }
            } else {
                emptyList()
            }
        val extras =
            SnapshotExtras(
                lanes = handPostedLanes.takeIf { LANE_FLAG in onFlags },
                factory =
                    byKind[SubjectKind.FACTORY.wire]?.singleOrNull()?.takeIf {
                        FACTORY_FLAG in onFlags
                    },
                heartbeats = latest.blockHeartbeats,
                cards = cards,
                laneSubjects = storedLaneSubjects.takeIf { LANE_SUBJECTS_FLAG in onFlags },
                sandboxRecords =
                    latest.records
                        .filter { it.subjectKey.startsWith(SANDBOX_KEY_PREFIX) }
                        .takeIf { SANDBOXES_FLAG in onFlags },
            )
        val hasPlan = records.any { it.kind == SubjectKind.PLAN.wire }
        return when {
            postedAt != null && hasPlan -> {
                val answer =
                    SnapshotBuilder.build(records, postedAt, featureCells = FEATURE_FLAG in onFlags)
                ResponseEntity.ok(SnapshotBlocks.withBlocks(answer, extras, now()))
            }

            extras.records.isNotEmpty() -> {
                ResponseEntity.ok(SnapshotBlocks.blocksOnly(extras, now()))
            }

            else -> {
                ResponseEntity.notFound().build()
            }
        }
    }
}

@Configuration(proxyBeanMethods = false)
class SnapshotConfiguration {
    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun latestView(
        environment: Environment,
        hikariSettings: HikariConfig,
    ): LatestView {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "cockpit-snapshot"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
            }
        return JdbcLatestView(pool)
    }
}
