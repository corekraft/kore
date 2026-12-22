package dev.kore.bff.cockpit

import java.time.Duration
import java.time.Instant
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

internal const val LANE_SOURCE_PREFIX = "lane:"

private val LANE_SILENT_AFTER: Duration = Duration.ofMinutes(30)
private val MAPPER = JsonMapper.builder().build()
private const val ANSWER_BYTE_CAP = 65_536
private const val LANES_FIELD = "lanes"
private const val LEFT_OUT_FIELD = "lanesLeftOut"

object SnapshotLanes {
    fun withLanes(
        answer: ObjectNode,
        laneRecords: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ): ObjectNode = answer.apply {
        laneRecords
            .maxOfOrNull { it.observedAt }
            ?.let { newest ->
                if (newest.isAfter(Instant.parse(get("generatedAt").asString()))) {
                    put("generatedAt", newest.toString())
                }
            }
        putLanes(laneRecords, heartbeats, now)
    }

    fun lanesOnly(
        laneRecords: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ): ObjectNode =
        MAPPER.createObjectNode().apply {
            put("schemaVersion", 1)
            put("observedAt", laneRecords.maxOf { asOf(it, heartbeats) }.toString())
            put("generatedAt", laneRecords.maxOf { it.observedAt }.toString())
            putArray("services")
            putArray("plans")
            putArray("changes")
            putLanes(laneRecords, heartbeats, now)
        }

    private fun asOf(
        lane: LatestRecord,
        heartbeats: Map<String, Instant>,
    ): Instant = heartbeats[lane.subjectKey] ?: lane.observedAt

    private fun ObjectNode.putLanes(
        records: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
    ) {
        val newestFirst = records.sortedByDescending { asOf(it, heartbeats) }
        val nodes = newestFirst.map { laneNode(it, asOf(it, heartbeats), now) }
        val lanes = putArray(LANES_FIELD)
        val fitting = countThatFits(bytesOf(this), nodes.map { bytesOf(it) })
        newestFirst
            .zip(nodes)
            .take(fitting)
            .sortedBy { (record, _) -> record.subjectKey.removePrefix(LANE_SOURCE_PREFIX) }
            .forEach { (_, node) -> lanes.add(node) }
        if (fitting < records.size) put(LEFT_OUT_FIELD, records.size - fitting)
    }

    private fun countThatFits(
        emptyBytes: Int,
        laneBytes: List<Int>,
    ): Int {
        val withCommas = laneBytes.runningReduce { total, bytes -> total + 1 + bytes }
        val allFit = emptyBytes + (withCommas.lastOrNull() ?: 0) <= ANSWER_BYTE_CAP
        return if (allFit) {
            laneBytes.size
        } else {
            withCommas
                .withIndex()
                .takeWhile { (index, bytes) ->
                    emptyBytes + bytes + leftOutBytes(laneBytes.size - index - 1) <= ANSWER_BYTE_CAP
                }
                .size
        }
    }

    private fun leftOutBytes(count: Int): Int = ",\"$LEFT_OUT_FIELD\":$count".length

    private fun bytesOf(node: ObjectNode): Int = MAPPER.writeValueAsBytes(node).size

    private fun laneNode(
        lane: LatestRecord,
        asOf: Instant,
        now: Instant,
    ): ObjectNode =
        (lane.body as ObjectNode).deepCopy().apply {
            put("asOf", asOf.toString())
            put("silent", Duration.between(asOf, now) >= LANE_SILENT_AFTER)
        }
}
