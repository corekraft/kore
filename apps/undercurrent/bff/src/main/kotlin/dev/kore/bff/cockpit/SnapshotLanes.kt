package dev.kore.bff.cockpit

import java.time.Duration
import java.time.Instant
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

internal const val LANE_SOURCE_PREFIX = "lane:"

private val LANE_SILENT_AFTER: Duration = Duration.ofMinutes(30)
private val MAPPER = JsonMapper.builder().build()

object SnapshotLanes {
    fun withLanes(
        answer: ObjectNode,
        laneRecords: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ): ObjectNode = answer.apply {
        set("lanes", lanes(laneRecords, heartbeats, now))
        laneRecords
            .maxOfOrNull { it.observedAt }
            ?.let { newest ->
                if (newest.isAfter(Instant.parse(get("generatedAt").asString()))) {
                    put("generatedAt", newest.toString())
                }
            }
    }

    fun lanesOnly(
        laneRecords: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ): ObjectNode {
        val lanes = lanes(laneRecords, heartbeats, now)
        return MAPPER.createObjectNode().apply {
            put("schemaVersion", 1)
            put("observedAt", laneRecords.maxOf { asOf(it, heartbeats) }.toString())
            put("generatedAt", laneRecords.maxOf { it.observedAt }.toString())
            putArray("services")
            putArray("plans")
            putArray("changes")
            set("lanes", lanes)
        }
    }

    private fun asOf(
        lane: LatestRecord,
        heartbeats: Map<String, Instant>,
    ): Instant = heartbeats[lane.subjectKey] ?: lane.observedAt

    private fun lanes(
        records: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ): ArrayNode =
        MAPPER.createArrayNode().apply {
            records
                .sortedBy { it.subjectKey.removePrefix(LANE_SOURCE_PREFIX) }
                .forEach { lane ->
                    val asOf = asOf(lane, heartbeats)
                    add(
                        (lane.body as ObjectNode).deepCopy().apply {
                            put("asOf", asOf.toString())
                            put("silent", Duration.between(asOf, now) >= LANE_SILENT_AFTER)
                        }
                    )
                }
        }
}
