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
const val MAX_LINK_CHARACTERS = 80

private const val MAX_KEY_CHARACTERS = 60
private const val SUBJECT_REFUSED = "subject-refused"
private val LINK_PATTERN = Regex("https://github\\.com/corekraft/[A-Za-z0-9._-]+/(issues|pull)/[0-9]+")
private val SCHEMA_MARKERS = listOf("ghp_", "github_pat_", "-----BEGIN", "/home/", "/Users/", "~/", "@")

sealed interface SubjectBuild {
    data class Built(val subject: LaneSubject) : SubjectBuild

    data class Refused(val code: String, val message: String) : SubjectBuild
}

private class Candidate(val station: Station, val line: LineRequest, val dot: Dot)

fun buildSubject(product: String, requests: List<SourceRequest>, now: Instant): SubjectBuild {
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
    candidates.firstNotNullOfOrNull { refusalOf(it) }?.let { return it }

    val ranked =
        candidates.sortedWith(
            compareBy<Candidate>(
                { bandRank(it.dot.band) },
                { abs(it.station.ordinal - Station.DELIVERING.ordinal) },
            ),
        )
    var chosen = ranked.take(MAX_SUBJECT_REQUESTS)
    var subject = subjectOf(product, now, counts, chosen)
    while (subject.toJson().toByteArray().size > MAX_SUBJECT_BYTES && chosen.isNotEmpty()) {
        chosen = chosen.dropLast(1)
        subject = subjectOf(product, now, counts, chosen)
    }
    return SubjectBuild.Built(subject)
}

private fun refusalOf(candidate: Candidate): SubjectBuild.Refused? {
    val source = candidate.line.request
    val named = nameOf(source)
    if (source.key.isEmpty() || source.key.length > MAX_KEY_CHARACTERS || problemIn(source.key) != null) {
        return refused(
            "$named has a key that is empty, longer than $MAX_KEY_CHARACTERS characters, or holds text that the subject refuses. " +
                "Give that request a key of 1 to $MAX_KEY_CHARACTERS characters with no token, path or @ sign, then push again. " +
                "The key is not shown, because it may hold a secret.",
        )
    }
    if (source.title.isEmpty()) {
        return refused(
            "The title of ${ownerOf(source)} is empty. Give it a title of 1 to $MAX_TITLE_CHARACTERS characters, then push again.",
        )
    }
    problemIn(source.title)?.let { problem ->
        return refused(
            "The title of ${ownerOf(source)} holds text that Lanes refuses ($problem). Remove it from the title, then push again.",
        )
    }
    if (!isValidLink(source.link)) {
        return refused(
            "The link of the request `${source.key}` titled ${quoted(source.title)} must be at most " +
                "$MAX_LINK_CHARACTERS characters and match " +
                "https://github.com/corekraft/<repo>/issues/<number> or .../pull/<number>. Link the issue by that address, then push again.",
        )
    }
    return null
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

private fun quoted(title: String): String = "\"${title.take(MAX_TITLE_CHARACTERS)}\""

private fun problemIn(text: String): String? =
    refusal(text) ?: SCHEMA_MARKERS.firstOrNull { text.contains(it) }?.let { "the marker `$it`" }

private fun refused(message: String): SubjectBuild.Refused = SubjectBuild.Refused(SUBJECT_REFUSED, message)

private fun bandRank(band: Band): Int =
    when (band) {
        Band.OLD -> 0
        Band.LATE -> 1
        Band.NORMAL -> 2
        Band.UNKNOWN -> 3
    }

private fun subjectOf(
    product: String,
    now: Instant,
    counts: Map<Station, Int>,
    chosen: List<Candidate>,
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
    )

private fun laneRequestOf(candidate: Candidate): LaneRequest {
    val source = candidate.line.request
    return LaneRequest(
        key = source.key,
        title = source.title.take(MAX_TITLE_CHARACTERS),
        link = source.link,
        station = candidate.station.name.lowercase(),
        spendCents = candidate.line.spendCents,
        currency = candidate.line.currency,
        band = candidate.dot.band.name.lowercase(),
        sign = candidate.dot.sign,
    )
}
