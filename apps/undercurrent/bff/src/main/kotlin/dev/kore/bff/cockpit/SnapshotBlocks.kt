package dev.kore.bff.cockpit

import java.time.Duration
import java.time.Instant
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

internal const val LANE_SOURCE_PREFIX = "lane:"

private val LANE_SILENT_AFTER: Duration = Duration.ofMinutes(30)
private val FACTORY_STALE_AFTER: Duration = Duration.ofMinutes(30)
private val MAPPER = JsonMapper.builder().build()
private const val ANSWER_BYTE_CAP = 65_536
private const val LANES_FIELD = "lanes"
private const val LEFT_OUT_FIELD = "lanesLeftOut"
private const val CARDS_LEFT_OUT_FIELD = "cardsLeftOut"
private const val SERVICES_FIELD = "services"
private const val FACTORY_FIELD = "factory"
private const val LANE_SUBJECTS_FIELD = "laneSubjects"
private const val LANE_SUBJECTS_LEFT_OUT_FIELD = "laneSubjectsLeftOut"
private const val SANDBOXES_FIELD = "sandboxes"
private const val SANDBOX_ITEMS_FIELD = "items"
private const val COMMA_BYTES = 1

data class SnapshotExtras(
    val lanes: List<LatestRecord>?,
    val factory: LatestRecord?,
    val heartbeats: Map<String, Instant>,
    val cards: List<ObjectNode> = emptyList(),
    val laneSubjects: List<LatestRecord>? = null,
    val sandboxRecords: List<LatestRecord>? = null,
) {
    val records: List<LatestRecord> =
        lanes.orEmpty() + listOfNotNull(factory) + laneSubjects.orEmpty() + sandboxRecords.orEmpty()
}

object SnapshotBlocks {
    fun withBlocks(
        answer: ObjectNode,
        extras: SnapshotExtras,
        now: Instant,
    ): ObjectNode = answer.apply {
        extras.records
            .maxOfOrNull { it.observedAt }
            ?.let { newest ->
                if (newest.isAfter(Instant.parse(get("generatedAt").asString()))) {
                    put("generatedAt", newest.toString())
                }
            }
        putBlocks(extras, now)
    }

    fun blocksOnly(
        extras: SnapshotExtras,
        now: Instant,
    ): ObjectNode =
        MAPPER.createObjectNode().apply {
            put("schemaVersion", 1)
            put("observedAt", extras.records.maxOf { asOf(it, extras.heartbeats) }.toString())
            put("generatedAt", extras.records.maxOf { it.observedAt }.toString())
            putArray("services")
            putArray("plans")
            putArray("changes")
            putBlocks(extras, now)
        }

    private fun ObjectNode.putBlocks(
        extras: SnapshotExtras,
        now: Instant,
    ) {
        val sandboxes = extras.sandboxRecords?.let { SandboxRows.of(it, now) }
        val sandboxesBytes = sandboxes?.let { emptySandboxesBytes(it.total) } ?: 0
        extras.factory?.let {
            set(FACTORY_FIELD, factoryNode(it, asOf(it, extras.heartbeats), now))
        }
        extras.lanes?.let {
            putLanes(
                it,
                extras.heartbeats,
                now,
                laneSubjectsBytes(extras.laneSubjects) + sandboxesBytes,
            )
        }
        extras.laneSubjects?.let { putLaneSubjects(it, extras.heartbeats, sandboxesBytes) }
        sandboxes?.let { putSandboxes(it) }
        putCards(extras.cards)
    }

    private fun ObjectNode.putSandboxes(list: SandboxList) {
        val block = putObject(SANDBOXES_FIELD)
        block.put("total", list.total)
        val items = block.putArray(SANDBOX_ITEMS_FIELD)
        val room = ANSWER_BYTE_CAP - bytesOf(this)
        var spent = 0
        list.items
            .takeWhile { item ->
                spent += bytesOf(item) + COMMA_BYTES
                spent <= room
            }
            .forEach { items.add(it) }
    }

    private fun laneSubjectsBytes(records: List<LatestRecord>?): Int {
        if (records == null) return 0
        val emptyListBytes = ",\"$LANE_SUBJECTS_FIELD\":[]".length
        return if (records.isEmpty()) {
            emptyListBytes
        } else {
            emptyListBytes + leftOutBytes(LANE_SUBJECTS_LEFT_OUT_FIELD, records.size)
        }
    }

    private fun ObjectNode.putLaneSubjects(
        records: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        reservedBytes: Int,
    ) {
        val subjects = putArray(LANE_SUBJECTS_FIELD)
        val (checked, refused) = records.partition { LaneSubjectCheck.check(it.body).isEmpty() }
        val newestFirst =
            checked.sortedWith(
                compareByDescending<LatestRecord> { asOf(it, heartbeats) }
                    .thenBy { it.body.path("product").asString() }
            )
        val fitting =
            countThatFits(
                bytesOf(this) + reservedBytes,
                newestFirst.map { bytesOf(it.body) },
                LANE_SUBJECTS_LEFT_OUT_FIELD,
                refused.size,
            )
        newestFirst.take(fitting).forEach { subjects.add(it.body) }
        val leftOut = refused.size + newestFirst.size - fitting
        if (leftOut > 0) put(LANE_SUBJECTS_LEFT_OUT_FIELD, leftOut)
    }

    private fun ObjectNode.putLanes(
        records: List<LatestRecord>,
        heartbeats: Map<String, Instant>,
        now: Instant,
        reservedBytes: Int,
    ) {
        val newestFirst = records.sortedByDescending { asOf(it, heartbeats) }
        val nodes = newestFirst.map { laneNode(it, asOf(it, heartbeats), now) }
        val lanes = putArray(LANES_FIELD)
        val fitting =
            countThatFits(bytesOf(this) + reservedBytes, nodes.map { bytesOf(it) }, LEFT_OUT_FIELD)
        newestFirst
            .zip(nodes)
            .take(fitting)
            .sortedBy { (record, _) -> record.subjectKey.removePrefix(LANE_SOURCE_PREFIX) }
            .forEach { (_, node) -> lanes.add(node) }
        if (fitting < records.size) put(LEFT_OUT_FIELD, records.size - fitting)
    }

    private fun ObjectNode.putCards(cards: List<ObjectNode>) {
        if (cards.isEmpty()) return
        val services = get(SERVICES_FIELD) as ArrayNode
        val built = mutableSetOf<String>()
        services.forEach { built.add(it.get("name").asString()) }
        val shown = cards.filterNot { it.get("name").asString() in built }
        val fitting = countThatFits(bytesOf(this), shown.map { bytesOf(it) }, CARDS_LEFT_OUT_FIELD)
        shown.take(fitting).forEach { services.add(it) }
        if (fitting < shown.size) put(CARDS_LEFT_OUT_FIELD, shown.size - fitting)
    }

    private fun laneNode(
        lane: LatestRecord,
        asOf: Instant,
        now: Instant,
    ): ObjectNode =
        stamped(lane, asOf).put("silent", Duration.between(asOf, now) >= LANE_SILENT_AFTER)

    private fun factoryNode(
        factory: LatestRecord,
        asOf: Instant,
        now: Instant,
    ): ObjectNode =
        stamped(factory, asOf).put("stale", Duration.between(asOf, now) > FACTORY_STALE_AFTER)

    private fun stamped(
        record: LatestRecord,
        asOf: Instant,
    ): ObjectNode = (record.body as ObjectNode).deepCopy().put("asOf", asOf.toString())
}

private fun countThatFits(
    emptyBytes: Int,
    laneBytes: List<Int>,
    leftOutField: String,
    alreadyLeftOut: Int = 0,
): Int {
    val withCommas = laneBytes.runningReduce { total, bytes -> total + 1 + bytes }
    val alreadyLeftOutBytes =
        if (alreadyLeftOut > 0) leftOutBytes(leftOutField, alreadyLeftOut) else 0
    val allFit =
        emptyBytes + (withCommas.lastOrNull() ?: 0) + alreadyLeftOutBytes <= ANSWER_BYTE_CAP
    return if (allFit) {
        laneBytes.size
    } else {
        withCommas
            .withIndex()
            .takeWhile { (index, bytes) ->
                emptyBytes +
                    bytes +
                    leftOutBytes(leftOutField, alreadyLeftOut + laneBytes.size - index - 1) <=
                    ANSWER_BYTE_CAP
            }
            .size
    }
}

private fun leftOutBytes(
    field: String,
    count: Int,
): Int = ",\"$field\":$count".length

private fun emptySandboxesBytes(total: Int): Int =
    ""","$SANDBOXES_FIELD":{"total":$total,"$SANDBOX_ITEMS_FIELD":[]}""".length

private fun bytesOf(node: JsonNode): Int = MAPPER.writeValueAsBytes(node).size
