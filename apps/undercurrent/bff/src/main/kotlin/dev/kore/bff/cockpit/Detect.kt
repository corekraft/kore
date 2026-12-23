package dev.kore.bff.cockpit

import java.time.Instant
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode

private const val TITLE_ALIAS = "title"
private val STRONG_ALIAS_KINDS = setOf("ideafile", "planfile", "flagname", "ticket")
private const val CREATED = "created"
private const val CHANGED = "changed"
private const val STATE_CHANGED = "stateChanged"

fun detect(
    previous: Snapshot?,
    next: Snapshot,
    source: Source,
    lookup: LatestLookup,
): List<ChangeRecord> {
    if (lookup.hasChangeSet(source.version)) return emptyList()
    val observedAt = Instant.parse(next.json.get("observedAt").asString())
    return next.json
        .get("services")
        .flatMap { service ->
            val name = service.get("name").asString()
            service.get("ideas").toList().map { idea -> Pair(name, idea) }
        }
        .mapNotNull { (service, idea) -> recordOf(service, idea, observedAt, source, lookup) }
}

private fun recordOf(
    service: String,
    idea: JsonNode,
    observedAt: Instant,
    source: Source,
    lookup: LatestLookup,
): ChangeRecord? {
    val link = "https://github.com/corekraft/kore/blob/${source.version}/${source.file}"
    val latest = latestOf(service, idea, lookup)
    if (latest == null) {
        return ChangeRecord(
            subjectKey = idea.get("subjectKey").asString(),
            kind = CREATED,
            before = null,
            after = summaryOf(idea),
            source = source,
            successorKey = null,
            sourceLink = link,
            observedAt = observedAt.toString(),
        )
    }
    if (Instant.parse(latest.observedAt).isAfter(observedAt)) return null
    val kind =
        when {
            textOf(latest.body, "title") != textOf(idea, "title") ||
                textOf(latest.body, "goal") != textOf(idea, "goal") -> CHANGED
            textOf(latest.body, "state") != textOf(idea, "state") -> STATE_CHANGED
            else -> return null
        }
    return ChangeRecord(
        subjectKey = latest.subjectKey,
        kind = kind,
        before = summaryOf(latest.body),
        after = summaryOf(idea),
        source = source,
        successorKey = null,
        sourceLink = link,
        observedAt = observedAt.toString(),
    )
}

private fun latestOf(service: String, idea: JsonNode, lookup: LatestLookup): LatestIdeaRecord? {
    val aliases =
        idea.get("aliases")?.toList().orEmpty().filter {
            it.get("kind").asString() in STRONG_ALIAS_KINDS
        }
    for (alias in aliases) {
        lookup
            .byAlias(service, alias.get("kind").asString(), alias.get("name").asString())
            ?.let { return it }
    }
    if (aliases.isNotEmpty()) return null
    val title = textOf(idea, "title") ?: return null
    return lookup.byAlias(service, TITLE_ALIAS, title)
}

private fun summaryOf(idea: JsonNode): ObjectNode =
    CHANGE_MAPPER
        .createObjectNode()
        .put("title", textOf(idea, "title"))
        .put("goal", textOf(idea, "goal"))
        .put("state", textOf(idea, "state"))

private fun textOf(node: JsonNode, field: String): String? = node.get(field)?.asString()
