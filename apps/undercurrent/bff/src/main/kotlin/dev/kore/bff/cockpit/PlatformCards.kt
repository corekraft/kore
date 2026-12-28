package dev.kore.bff.cockpit

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

internal const val PLATFORM_CARDS_FLAG = "undercurrent.cockpit-platform-cards"

internal const val PLATFORM_CARDS_KEY = "undercurrent:platform-cards"

private const val CARDS_FIELD = "cards"
private const val AS_OF = "asOf"
private const val LINE_TIME_FIELD = "lineTime"
private const val PLATFORM_FIELD = "platform"
private const val READ_PREFIX = ", read "
private val COMMIT_LINE = Regex("(.*), read \\d{2}-\\d{2} \\d{2}:\\d{2}Z")
private val READ_AT: DateTimeFormatter =
    DateTimeFormatter.ofPattern("MM-dd HH:mm'Z'").withZone(ZoneOffset.UTC)

internal object PlatformCards {
    fun storedOf(post: JsonNode): List<ObjectNode> {
        val planned = mutableSetOf<String>()
        post.get("plans").forEach { planned.add(it.get("service").asString()) }
        val cards = mutableListOf<ObjectNode>()
        post.get("services").forEach {
            if (it.get("name").asString() !in planned) cards.add(storedCard(it as ObjectNode))
        }
        return cards
    }

    fun servedOf(
        record: LatestRecord,
        postedAt: Instant,
    ): List<ObjectNode> {
        val cards = mutableListOf<ObjectNode>()
        record.body.get(CARDS_FIELD)?.forEach { cards.add(servedCard(it as ObjectNode, postedAt)) }
        return cards
    }

    private fun storedCard(service: ObjectNode): ObjectNode {
        val card = service.deepCopy()
        val line = COMMIT_LINE.matchEntire(card.get("name").asString())
        if (line != null) {
            card.put("name", line.groupValues[1])
            card.put(LINE_TIME_FIELD, true)
        }
        withoutAsOf(card)
        return card
    }

    private fun servedCard(
        stored: ObjectNode,
        postedAt: Instant,
    ): ObjectNode {
        val card = stored.deepCopy()
        if (card.remove(LINE_TIME_FIELD)?.booleanValue() == true) {
            card.put("name", card.get("name").asString() + READ_PREFIX + READ_AT.format(postedAt))
        }
        card.put(PLATFORM_FIELD, true)
        val asOf = postedAt.toString()
        listOf("ideas", "features").forEach { field ->
            card.get(field)?.forEach { (it as ObjectNode).put(AS_OF, asOf) }
        }
        card.get("uptime")?.properties()?.forEach { (it.value as ObjectNode).put(AS_OF, asOf) }
        return card
    }

    private fun withoutAsOf(node: JsonNode) {
        when (node) {
            is ObjectNode -> {
                node.remove(AS_OF)
                node.properties().forEach { withoutAsOf(it.value) }
            }

            is ArrayNode -> {
                node.forEach { withoutAsOf(it) }
            }
        }
    }
}
