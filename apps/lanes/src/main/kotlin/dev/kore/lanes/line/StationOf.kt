package dev.kore.lanes.line

import dev.kore.lanes.github.IssueState
import java.time.Duration
import java.time.Instant

data class IssueRecord(
    val number: Int,
    val title: String,
    val link: String,
    val labels: List<String>,
    val state: IssueState,
    val stateReason: StateReason?,
    val createdAt: Instant,
    val closedAt: Instant?,
    val openSubIssues: Int,
    val closedSubIssues: Int,
)

enum class StateReason { COMPLETED, NOT_PLANNED }

sealed interface Placement {
    data class Placed(val request: SourceRequest) : Placement

    data class Skipped(val reason: String) : Placement
}

private const val REQUEST_LABEL = "lanes:request"
private const val PRODUCT_PREFIX = "product-"
private const val NO_PRODUCT_LABEL = "product-none"
private val GRILLING_LABELS = setOf("wayfinder:grilling", "needs-info")
private val LIVE_WINDOW: Duration = Duration.ofDays(7)

fun stationOf(issue: IssueRecord, now: Instant): Placement {
    if (REQUEST_LABEL !in issue.labels) {
        return skip(issue, "has no `$REQUEST_LABEL` label. Add that label to put it on a line.")
    }
    val products = issue.labels.filter { it.startsWith(PRODUCT_PREFIX) && it != NO_PRODUCT_LABEL }
    if (products.isEmpty()) {
        return skip(issue, "has no product label. Add one `product-<name>` label, other than `$NO_PRODUCT_LABEL`.")
    }
    if (products.size > 1) {
        val names = products.joinToString(", ") { "`$it`" }
        return skip(issue, "has ${products.size} product labels: $names. Keep one `product-<name>` label.")
    }
    val product = products.single().removePrefix(PRODUCT_PREFIX)
    return when (val slot = slotOf(issue, now)) {
        is Slot.On ->
            Placement.Placed(
                SourceRequest(
                    product = product,
                    key = "$product-${issue.number}",
                    title = issue.title,
                    link = issue.link,
                    station = slot.station,
                    enteredAt = slot.enteredAt,
                ),
            )
        is Slot.Off -> skip(issue, slot.reason)
    }
}

private sealed interface Slot {
    data class On(val station: Station, val enteredAt: Instant?) : Slot

    data class Off(val reason: String) : Slot
}

private fun slotOf(issue: IssueRecord, now: Instant): Slot =
    if (issue.state == IssueState.OPEN) openSlot(issue) else closedSlot(issue, now)

private fun openSlot(issue: IssueRecord): Slot =
    when {
        issue.labels.any { it in GRILLING_LABELS } -> Slot.On(Station.GRILLING, null)
        issue.openSubIssues == 0 && issue.closedSubIssues == 0 -> Slot.On(Station.RECEIVED, issue.createdAt)
        issue.closedSubIssues == 0 -> Slot.On(Station.SPECCED, null)
        else -> Slot.On(Station.DELIVERING, null)
    }

private fun closedSlot(issue: IssueRecord, now: Instant): Slot {
    if (issue.stateReason != StateReason.COMPLETED) {
        return Slot.Off("is not closed as completed, so it is not on the line.")
    }
    if (issue.openSubIssues > 0) {
        return Slot.On(Station.DELIVERING, null)
    }
    val closedAt =
        issue.closedAt
            ?: return Slot.Off(
                "is closed as completed with no close time, so its live window cannot be checked. " +
                    "Read the issue from GitHub again. If it still has no close time, reopen it and close it as completed.",
            )
    if (closedAt.isBefore(now.minus(LIVE_WINDOW))) {
        return Slot.Off("was closed as completed more than 7 days ago, so it is not on the line.")
    }
    return Slot.On(Station.LIVE, closedAt)
}

private fun skip(issue: IssueRecord, reason: String): Placement.Skipped =
    Placement.Skipped("\"${issue.title}\" (${issue.link}) $reason")
