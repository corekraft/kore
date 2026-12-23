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

private const val SUBJECT_REFUSED = "subject-refused"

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
    refusal(source.title)?.let { reason ->
        return SubjectBuild.Refused(
            SUBJECT_REFUSED,
            "The title of the request `${source.key}` fails the redaction check ($reason), so Lanes does not push the subject. " +
                "Remove the text from the title, then push again.",
        )
    }
    if (source.link.length > MAX_LINK_CHARACTERS) {
        return SubjectBuild.Refused(
            SUBJECT_REFUSED,
            "The link of the request `${source.key}` is ${source.link.length} characters, and a subject allows at most " +
                "$MAX_LINK_CHARACTERS. Link the issue by its short address, such as https://github.com/corekraft/kore/issues/8291, " +
                "then push again.",
        )
    }
    return null
}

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
