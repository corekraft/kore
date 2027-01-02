package dev.kore.lanes.wayfinder.review

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.StoredChange
import dev.kore.lanes.wayfinder.WayfinderController
import dev.kore.lanes.wayfinder.order.UnreadableChange
import java.time.Clock
import java.time.Duration
import java.time.Instant
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

data class ReviewEntry(val issue: Int, val reason: String, val ageSeconds: Long, val untrustedText: String)

data class ReviewList(val reviews: List<ReviewEntry>, val version: Long)

@Component
class ListReviews(private val changes: ChangeLog, private val clock: Clock) {
    fun list(): ReviewList {
        val version = changes.lastVersion()
        val log = changes.read(version)
        val decisions = log.filter { it.kind == DECIDED_KIND }
        val waiting = log.filter { it.kind == REVIEW_KIND }
            .groupBy { issueOf(it) }
            .values
            .map { reviews -> reviews.maxBy { it.version } }
            .filter { review -> decisions.none { decision -> issueOf(decision) == issueOf(review) && decision.version > review.version } }
            .sortedBy { issueOf(it) }
            .map { ReviewEntry(issueOf(it), REASON, ageOf(it), textOf(it, "why")) }
        return ReviewList(waiting, version)
    }

    private fun issueOf(change: StoredChange): Int =
        (change.body["issue"] as? Number)?.toInt() ?: throw UnreadableChange(change.version, change.kind, "issue")

    private fun textOf(change: StoredChange, field: String): String =
        change.body[field] as? String ?: throw UnreadableChange(change.version, change.kind, field)

    private fun ageOf(change: StoredChange): Long =
        Duration.between(Instant.parse(change.recordedAt), clock.instant()).seconds.coerceAtLeast(0L)

    companion object {
        const val REVIEW_KIND = "review-needed"
        const val DECIDED_KIND = "issue-decided"
        const val REASON = "An outside issue needs a decision."
    }
}

@RestController
class ListReviewsController(
    private val gate: BearerGate,
    private val flags: FlagSource,
    private val reviews: ListReviews,
) {
    @GetMapping(PATH)
    fun list(@RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?): ResponseEntity<*> {
        if (!isOn(WayfinderController.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        return when (val verdict = gate.check(authorization, WayfinderController.READ_SCOPE)) {
            is GateVerdict.Admitted -> answer()
            is GateVerdict.Refused -> ResponseEntity.status(verdict.status).body(verdict.error)
        }
    }

    private fun answer(): ResponseEntity<*> =
        try {
            ResponseEntity.ok(reviews.list())
        } catch (unreadable: UnreadableChange) {
            ResponseEntity.status(HttpStatus.CONFLICT).body(unreadableChange(unreadable))
        } catch (unavailable: ChangeLogUnavailable) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(unavailable.error)
        }

    private fun unreadableChange(unreadable: UnreadableChange) = ErrorBody(
        code = "unreadable-change",
        message = "Lanes cannot read the field `${unreadable.field}` of change version ${unreadable.version} of kind `${unreadable.kind}`, so it lists no reviews until that row reads.",
        next = "Set the field `${unreadable.field}` of row ${unreadable.version} in the table wayfinder_changes of the Lanes database to ${expectedTypeOf(unreadable.field)}, then call GET ${PATH} again. Only an operator with database access to Lanes can do this.",
    )

    private fun expectedTypeOf(field: String): String = if (field == "issue") "a whole number" else "a text"

    companion object {
        const val PATH = "/wayfinder/reviews"
    }
}
