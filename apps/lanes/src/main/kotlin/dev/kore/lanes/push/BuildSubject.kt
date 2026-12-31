package dev.kore.lanes.push

import dev.kore.lanes.line.Band
import dev.kore.lanes.line.Dot
import dev.kore.lanes.line.LineRequest
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import dev.kore.lanes.line.dotOf
import dev.kore.lanes.line.lineOf
import dev.kore.lanes.redaction.refusal
import java.time.Instant
import kotlin.math.abs

const val MAX_SUBJECT_REQUESTS = 50
const val MAX_SUBJECT_BYTES = 16 * 1024
const val MAX_TITLE_CHARACTERS = 120
const val MAX_ITEM_TITLE_CHARACTERS = 80
const val MAX_LINK_CHARACTERS = 80

const val MAX_CURRENT_WORK = 10
const val MAX_PULL_REQUESTS = 10
const val MAX_BLOCKERS = 5
const val MAX_ASKS = 5

private const val MAX_KEY_CHARACTERS = 60
private const val SUBJECT_REFUSED = "subject-refused"
private val LINK_PATTERN = Regex("https://github\\.com/corekraft/[A-Za-z0-9._-]+/(issues|pull)/[0-9]+")
private val PRODUCT_PATTERN = Regex("[a-z0-9-]{1,40}")
private val SCHEMA_MARKERS = listOf("ghp_", "github_pat_", "-----BEGIN", "/home/", "/Users/", "~/", "@")

sealed interface SubjectBuild {
    data class Built(val subject: LaneSubject, val notices: List<String> = emptyList()) : SubjectBuild

    data class Refused(val code: String, val message: String) : SubjectBuild
}

private class Candidate(val station: Station, val line: LineRequest, val dot: Dot)

fun buildSubject(
    product: String,
    requests: List<SourceRequest>,
    now: Instant,
    fields: SourceFields = SourceFields(),
): SubjectBuild {
    val lines = lineOf(product, requests, now)
    val counts = lines.associate { it.station to it.requests.size }
    val maxSpend = lines.flatMap { it.requests }.mapNotNull { it.spendCents }.maxOrNull() ?: 0L
    val candidates =
        lines.flatMap { line ->
            line.requests.map { lineRequest ->
                Candidate(
                    station = line.station,
                    line = lineRequest,
                    dot =
                        dotOf(
                            spendCents = lineRequest.spendCents,
                            ageMinutes = lineRequest.ageMinutes?.toInt(),
                            normalAgeMinutes = lineRequest.normalAgeMinutes?.toInt(),
                            maxSpendCents = maxSpend,
                        ),
                )
            }
        }
    val notices = mutableListOf<String>()
    val kept = mutableListOf<Candidate>()
    for (candidate in candidates) {
        val refusal = keyOrLinkRefusalOf(candidate.line.request)
        if (refusal != null) {
            notices += refusal.message
        } else {
            kept += candidate
        }
    }
    notices += kept.mapNotNull { titleNoticeOf(it.line.request) }
    fieldsRefusalOf(fields)?.let { return it }

    val ranked =
        kept.sortedWith(
            compareBy<Candidate>(
                { bandRank(it.dot.band) },
                { abs(it.station.ordinal - Station.DELIVERING.ordinal) },
            ),
        )
    var chosen = ranked.take(MAX_SUBJECT_REQUESTS)
    var lists = listsOf(fields)
    var subject = subjectOf(product, now, counts, chosen, lists)
    while (subject.toJson().toByteArray().size > MAX_SUBJECT_BYTES) {
        if (chosen.isNotEmpty()) {
            chosen = chosen.dropLast(1)
        } else {
            lists = lists.dropLastItem() ?: break
        }
        subject = subjectOf(product, now, counts, chosen, lists)
    }
    return SubjectBuild.Built(subject, notices)
}

private fun keyOrLinkRefusalOf(source: SourceRequest): SubjectBuild.Refused? {
    val named = nameOf(source)
    if (source.key.isEmpty() || source.key.length > MAX_KEY_CHARACTERS || problemIn(source.key) != null) {
        return refused(
            "$named has a key that is empty, longer than $MAX_KEY_CHARACTERS characters, or holds text that the subject refuses. " +
                "Give that request a key of 1 to $MAX_KEY_CHARACTERS characters with no token, path or @ sign, then push again. " +
                "The key is not shown, because it may hold a secret.",
        )
    }
    if (!isValidLink(source.link)) {
        val titleForMessage = if (isNameableByTitle(source.title)) " titled ${quoted(source.title)}" else ""
        return refused(
            "The link of the request `${source.key}`$titleForMessage must be at most " +
                "$MAX_LINK_CHARACTERS characters and match " +
                "https://github.com/corekraft/<repo>/issues/<number> or .../pull/<number>. Link the issue by that address, then push again.",
        )
    }
    return null
}

private fun shownTitleOf(source: SourceRequest): String =
    if (isNameableByTitle(source.title)) takeAtCharacter(source.title, MAX_TITLE_CHARACTERS) else "#${source.key}: title not shown"

private fun titleNoticeOf(source: SourceRequest): String? =
    if (isNameableByTitle(source.title)) {
        null
    } else {
        "The title of ${ownerOf(source)} is not shown. The subject holds `#${source.key}: title not shown` in its place. " +
            "Remove the secret-like text from the title, or give a title of 1 to $MAX_TITLE_CHARACTERS characters without it, then push again."
    }

private fun nameOf(source: SourceRequest): String {
    val byTitle = isNameableByTitle(source.title)
    val byLink = isValidLink(source.link)
    return when {
        byTitle && byLink -> "the request titled ${quoted(source.title)} at ${source.link}"
        byTitle -> "the request titled ${quoted(source.title)}"
        byLink -> "the request at ${source.link}"
        else -> "a request with an invalid link"
    }
}

private fun ownerOf(source: SourceRequest): String =
    if (isValidLink(source.link)) "the request at ${source.link} (key `${source.key}`)" else "the request `${source.key}`"

private fun isValidLink(link: String): Boolean =
    link.length <= MAX_LINK_CHARACTERS && LINK_PATTERN.matches(link) && problemIn(link) == null

private fun isNameableByTitle(title: String): Boolean = title.isNotEmpty() && problemIn(title) == null

private fun quoted(title: String): String = "\"${takeAtCharacter(title, MAX_TITLE_CHARACTERS)}\""

private fun problemIn(text: String): String? =
    refusal(text) ?: SCHEMA_MARKERS.firstOrNull { text.contains(it) }?.let { "the marker `$it`" }

private fun refused(message: String): SubjectBuild.Refused = SubjectBuild.Refused(SUBJECT_REFUSED, message)

private fun takeAtCharacter(text: String, maxUtf16Units: Int): String {
    if (text.isEmpty()) return text
    if (text.length <= maxUtf16Units) return text
    var result = text.substring(0, maxUtf16Units)
    if (result.isNotEmpty() && Character.isHighSurrogate(result.last())) {
        result = result.dropLast(1)
    }
    return result
}

private fun bandRank(band: Band): Int =
    when (band) {
        Band.OLD -> 0
        Band.LATE -> 1
        Band.NORMAL -> 2
        Band.UNKNOWN -> 3
    }

private fun fieldsRefusalOf(fields: SourceFields): SubjectBuild.Refused? {
    val anyList = listOf(fields.currentWork, fields.blockers, fields.asks, fields.pullRequests).any { it != null }
    if (anyList && fields.fieldsReadAt == null) {
        return refused(
            "The subject holds current work, blockers, asks or pull requests, and it needs fieldsReadAt, the UTC time that Lanes read those sources. " +
                "Give fieldsReadAt that time, then push again.",
        )
    }
    fields.currentWork?.firstNotNullOfOrNull { itemLinkRefusalOf(it, "current work item") }?.let { return it }
    fields.blockers?.firstNotNullOfOrNull { blockerLinkRefusalOf(it) }?.let { return it }
    fields.asks?.firstNotNullOfOrNull { itemLinkRefusalOf(it, "ask") }?.let { return it }
    fields.pullRequests?.firstNotNullOfOrNull { itemLinkRefusalOf(it, "pull request") }?.let { return it }
    return null
}

private fun itemLinkRefusalOf(item: SourceItem, kind: String): SubjectBuild.Refused? {
    if (!isValidLink(item.link)) {
        val titleForMessage = if (isNameableByTitle(item.title)) " titled ${quoted(item.title)}" else ""
        return refused(
            "The link of the $kind$titleForMessage must be at most $MAX_LINK_CHARACTERS characters and match " +
                "https://github.com/corekraft/<repo>/issues/<number> or .../pull/<number>. Link it by that address, then push again.",
        )
    }
    return null
}

private fun blockerLinkRefusalOf(blocker: SourceBlocker): SubjectBuild.Refused? {
    itemLinkRefusalOf(SourceItem(blocker.title, blocker.link), "blocker")?.let { return it }
    if (!isValidLink(blocker.blockerLink)) {
        return refused(
            "The blocking link of ${itemNameOf("blocker", blocker.link)} must be at most $MAX_LINK_CHARACTERS characters and match " +
                "https://github.com/corekraft/<repo>/issues/<number> or .../pull/<number>. Link the blocking issue by that address, then push again.",
        )
    }
    if (!PRODUCT_PATTERN.matches(blocker.blockerProduct)) {
        return refused(
            "The blocking product of ${itemNameOf("blocker", blocker.link)} must be 1 to 40 characters, each a to z, 0 to 9 or -. " +
                "Name the product of the blocking issue, then push again.",
        )
    }
    return null
}

private fun shouldReplaceTitle(title: String): Boolean = title.isEmpty() || problemIn(title) != null

private fun itemNameOf(kind: String, link: String): String =
    if (isValidLink(link)) "the $kind at $link" else "a $kind with an invalid link"

private data class SubjectLists(
    val fieldsReadAt: String?,
    val currentWork: LaneList<LaneItem>?,
    val blockers: LaneList<LaneBlocker>?,
    val asks: LaneList<LaneItem>?,
    val pullRequests: LaneList<LaneItem>?,
) {
    fun dropLastItem(): SubjectLists? =
        currentWork?.takeIf { it.items.isNotEmpty() }?.let { copy(currentWork = it.withoutLastItem()) }
            ?: pullRequests?.takeIf { it.items.isNotEmpty() }?.let { copy(pullRequests = it.withoutLastItem()) }
            ?: blockers?.takeIf { it.items.isNotEmpty() }?.let { copy(blockers = it.withoutLastItem()) }
            ?: asks?.takeIf { it.items.isNotEmpty() }?.let { copy(asks = it.withoutLastItem()) }
}

private fun <T> LaneList<T>.withoutLastItem(): LaneList<T> = copy(items = items.dropLast(1))

private fun listsOf(fields: SourceFields): SubjectLists =
    SubjectLists(
        fieldsReadAt = fields.fieldsReadAt?.toString(),
        currentWork = capped(fields.currentWork, MAX_CURRENT_WORK) { itemOf(it) },
        blockers = capped(fields.blockers, MAX_BLOCKERS) { blockerOf(it) },
        asks = capped(fields.asks, MAX_ASKS) { itemOf(it) },
        pullRequests = capped(fields.pullRequests, MAX_PULL_REQUESTS) { itemOf(it) },
    )

private fun <S, T> capped(source: List<S>?, limit: Int, make: (S) -> T): LaneList<T>? =
    source?.let { LaneList(total = it.size, items = it.take(limit).map(make)) }

private fun itemOf(source: SourceItem): LaneItem {
    val title = if (shouldReplaceTitle(source.title)) "Title not shown" else takeAtCharacter(source.title, MAX_ITEM_TITLE_CHARACTERS)
    return LaneItem(title, source.link)
}

private fun blockerOf(source: SourceBlocker): LaneBlocker {
    val title = if (shouldReplaceTitle(source.title)) "Title not shown" else takeAtCharacter(source.title, MAX_ITEM_TITLE_CHARACTERS)
    return LaneBlocker(
        title = title,
        link = source.link,
        blockerLink = source.blockerLink,
        blockerProduct = source.blockerProduct,
    )
}

private fun subjectOf(
    product: String,
    now: Instant,
    counts: Map<Station, Int>,
    chosen: List<Candidate>,
    lists: SubjectLists,
): LaneSubject =
    LaneSubject(
        product = product,
        observedAt = now.toString(),
        stations =
            LaneStations(
                received = counts.getValue(Station.RECEIVED),
                grilling = counts.getValue(Station.GRILLING),
                specced = counts.getValue(Station.SPECCED),
                delivering = counts.getValue(Station.DELIVERING),
                live = counts.getValue(Station.LIVE),
            ),
        requests = chosen.map { laneRequestOf(it) },
        fieldsReadAt = lists.fieldsReadAt,
        currentWork = lists.currentWork,
        blockers = lists.blockers,
        asks = lists.asks,
        pullRequests = lists.pullRequests,
    )

private fun laneRequestOf(candidate: Candidate): LaneRequest {
    val source = candidate.line.request
    return LaneRequest(
        key = source.key,
        title = shownTitleOf(source),
        link = source.link,
        station = candidate.station.name.lowercase(),
        spendCents = candidate.line.spendCents,
        currency = candidate.line.currency,
        band = candidate.dot.band.name.lowercase(),
        sign = candidate.dot.sign,
    )
}
