package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode

private const val IDEA_FILE_ALIAS = "ideafile"
private const val TITLE_ALIAS = "title"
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
    return next.json
        .get("services")
        .flatMap { service -> service.get("ideas").toList() }
        .mapNotNull { idea -> recordOf(idea, source, lookup) }
}

private fun recordOf(idea: JsonNode, source: Source, lookup: LatestLookup): ChangeRecord? {
    val link = "https://github.com/corekraft/kore/blob/${source.version}/${source.file}"
    val latest = latestOf(idea, lookup)
    if (latest == null) {
        return ChangeRecord(
            subjectKey = idea.get("subjectKey").asString(),
            kind = CREATED,
            before = null,
            after = summaryOf(idea),
            source = source,
            successorKey = null,
            sourceLink = link,
        )
    }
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
    )
}

private fun latestOf(idea: JsonNode, lookup: LatestLookup): LatestIdeaRecord? {
    val aliases = idea.get("aliases")?.toList().orEmpty()
    for (alias in aliases) {
        lookup.byAlias(IDEA_FILE_ALIAS, alias.asString())?.let { return it }
    }
    return textOf(idea, "title")?.let { lookup.byAlias(TITLE_ALIAS, it) }
}

private fun summaryOf(idea: JsonNode): ObjectNode =
    CHANGE_MAPPER
        .createObjectNode()
        .put("title", textOf(idea, "title"))
        .put("state", textOf(idea, "state"))

private fun textOf(node: JsonNode, field: String): String? = node.get(field)?.asString()
