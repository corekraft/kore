package dev.kore.bff.cockpit

import java.time.Instant
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode

private const val TITLE_ALIAS = "title"
private val STRONG_ALIAS_KINDS = setOf("ideafile", "planfile", "flagname", "ticket")
private const val CREATED = "created"
private const val CHANGED = "changed"
private const val STATE_CHANGED = "stateChanged"

data class AliasConflict(
    val title: String,
    val subjectKeys: List<String>,
)

data class Detection(
    val records: List<ChangeRecord>,
    val conflicts: List<AliasConflict>,
)

private data class Outcome(
    val record: ChangeRecord?,
    val conflict: AliasConflict?,
)

fun detect(
    next: Snapshot,
    source: Source,
    lookup: LatestLookup,
): Detection {
    if (lookup.hasChangeSet(source)) return Detection(emptyList(), emptyList())
    val observedAt = Instant.parse(next.json.get("observedAt").asString())
    val outcomes =
        next.json
            .get("services")
            .flatMap { service ->
                val name = service.get("name").asString()
                service.get("ideas").toList().map { idea -> Pair(name, idea) }
            }
            .map { (service, idea) -> outcomeOf(service, idea, observedAt, source, lookup) }
    return Detection(
        records = outcomes.mapNotNull { it.record },
        conflicts = outcomes.mapNotNull { it.conflict },
    )
}

private fun outcomeOf(
    service: String,
    idea: JsonNode,
    observedAt: Instant,
    source: Source,
    lookup: LatestLookup,
): Outcome {
    val strong =
        idea.get("aliases")?.toList().orEmpty().filter {
            it.get("kind").asString() in STRONG_ALIAS_KINDS
        }
    val matches = strong.mapNotNull { alias ->
        lookup.byAlias(service, alias.get("kind").asString(), alias.get("name").asString())
    }
    val subjectKeys = matches.map { it.subjectKey }.distinct()
    if (subjectKeys.size > 1) {
        return Outcome(null, AliasConflict(textOf(idea, "title").orEmpty(), subjectKeys))
    }
    val latest =
        matches.firstOrNull() ?: if (strong.isEmpty()) titleMatch(service, idea, lookup) else null
    return Outcome(recordOf(latest, idea, observedAt, source), null)
}

private fun titleMatch(
    service: String,
    idea: JsonNode,
    lookup: LatestLookup,
): LatestIdeaRecord? {
    val title = textOf(idea, "title") ?: return null
    return lookup.byAlias(service, TITLE_ALIAS, title)
}

private fun recordOf(
    latest: LatestIdeaRecord?,
    idea: JsonNode,
    observedAt: Instant,
    source: Source,
): ChangeRecord? {
    val link = "https://github.com/corekraft/kore/blob/${source.version}/${source.file}"
    return when {
        latest == null -> createdRecord(idea, observedAt, source, link)
        Instant.parse(latest.observedAt).isAfter(observedAt) -> null
        else -> changedRecord(latest, idea, observedAt, source, link)
    }
}

private fun createdRecord(
    idea: JsonNode,
    observedAt: Instant,
    source: Source,
    link: String,
): ChangeRecord =
    ChangeRecord(
        subjectKey = idea.get("subjectKey").asString(),
        kind = CREATED,
        before = null,
        after = summaryOf(idea),
        source = source,
        successorKey = null,
        sourceLink = link,
        observedAt = observedAt.toString(),
    )

private fun changedRecord(
    latest: LatestIdeaRecord,
    idea: JsonNode,
    observedAt: Instant,
    source: Source,
    link: String,
): ChangeRecord? {
    val current = currentOf(latest.body)
    return kindOf(current, idea)?.let { kind ->
        ChangeRecord(
            subjectKey = latest.subjectKey,
            kind = kind,
            before = summaryOf(current),
            after = summaryOf(idea),
            source = source,
            successorKey = null,
            sourceLink = link,
            observedAt = observedAt.toString(),
        )
    }
}

private fun kindOf(
    current: JsonNode,
    idea: JsonNode,
): String? =
    when {
        textOf(current, "title") != textOf(idea, "title") ||
            textOf(current, "goal") != textOf(idea, "goal") -> CHANGED

        textOf(current, "state") != textOf(idea, "state") -> STATE_CHANGED

        else -> null
    }

private fun currentOf(stored: JsonNode): JsonNode {
    val after = stored.get("after")
    return if (after == null || after.isNull) stored else after
}

private fun summaryOf(idea: JsonNode): ObjectNode =
    CHANGE_MAPPER.createObjectNode()
        .put("title", textOf(idea, "title"))
        .put("goal", textOf(idea, "goal"))
        .put("state", textOf(idea, "state"))

private fun textOf(
    node: JsonNode,
    field: String,
): String? = node.get(field)?.asString()
