package dev.kore.lanes.line

import dev.kore.lanes.github.IssueState
import java.time.Duration
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class StationOfTest {
    private val now: Instant = Instant.parse("2026-12-23T12:00:00Z")
    private val created: Instant = now.minus(Duration.ofDays(30))

    private fun issue(
        number: Int = 8447,
        labels: List<String> = listOf("lanes:request", "product-lanes"),
        state: IssueState = IssueState.OPEN,
        stateReason: StateReason? = null,
        closedAt: Instant? = null,
        openSubIssues: Int = 0,
        closedSubIssues: Int = 0,
    ) = IssueRecord(
        number = number,
        title = "Issue $number",
        link = "https://github.com/corekraft/kore/issues/$number",
        labels = labels,
        state = state,
        stateReason = stateReason,
        createdAt = created,
        closedAt = closedAt,
        openSubIssues = openSubIssues,
        closedSubIssues = closedSubIssues,
    )

    private fun placed(record: IssueRecord): SourceRequest {
        val result = stationOf(record, now)
        assertThat(result).isInstanceOf(Placement.Placed::class.java)
        return (result as Placement.Placed).request
    }

    private fun skipReason(record: IssueRecord): String {
        val result = stationOf(record, now)
        assertThat(result).isInstanceOf(Placement.Skipped::class.java)
        return (result as Placement.Skipped).reason
    }

    @Test
    fun `puts an open issue with the grilling label on grilling`() {
        assertThat(placed(issue(labels = listOf("lanes:request", "product-lanes", "wayfinder:grilling"))).station)
            .isEqualTo(Station.GRILLING)
    }

    @Test
    fun `keeps an open issue with the grilling label on grilling, though it has a closed sub-issue`() {
        val request =
            placed(
                issue(
                    labels = listOf("lanes:request", "product-lanes", "wayfinder:grilling"),
                    openSubIssues = 0,
                    closedSubIssues = 1,
                ),
            )

        assertThat(request.station).isEqualTo(Station.GRILLING)
    }

    @Test
    fun `puts an open issue with the needs-info label on grilling`() {
        assertThat(placed(issue(labels = listOf("lanes:request", "product-lanes", "needs-info"))).station)
            .isEqualTo(Station.GRILLING)
    }

    @Test
    fun `puts an open issue with no sub-issue on received, entered at its creation time`() {
        val request = placed(issue())

        assertThat(request.station).isEqualTo(Station.RECEIVED)
        assertThat(request.enteredAt).isEqualTo(created)
    }

    @Test
    fun `puts an open issue with sub-issues and none closed on specced, with no entry time`() {
        val request = placed(issue(openSubIssues = 2))

        assertThat(request.station).isEqualTo(Station.SPECCED)
        assertThat(request.enteredAt).isNull()
    }

    @Test
    fun `puts an open issue with a closed sub-issue on delivering`() {
        val request = placed(issue(openSubIssues = 1, closedSubIssues = 1))

        assertThat(request.station).isEqualTo(Station.DELIVERING)
        assertThat(request.enteredAt).isNull()
    }

    @Test
    fun `puts a closed issue with an open sub-issue on delivering, though it is closed as completed`() {
        val request =
            placed(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    closedAt = now.minus(Duration.ofDays(1)),
                    openSubIssues = 1,
                ),
            )

        assertThat(request.station).isEqualTo(Station.DELIVERING)
        assertThat(request.enteredAt).isNull()
    }

    @Test
    fun `puts an issue closed as completed in the last 7 days with no open sub-issue on live, entered at its close time`() {
        val closed = now.minus(Duration.ofDays(2))

        val request =
            placed(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    closedAt = closed,
                    closedSubIssues = 1,
                ),
            )

        assertThat(request.station).isEqualTo(Station.LIVE)
        assertThat(request.enteredAt).isEqualTo(closed)
    }

    @Test
    fun `leaves out an issue closed as completed more than 7 days ago`() {
        val reason =
            skipReason(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    closedAt = now.minus(Duration.ofDays(10)),
                ),
            )

        assertThat(reason).contains("more than 7 days ago")
    }

    @Test
    fun `leaves out an issue closed as not planned`() {
        val result =
            stationOf(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.NOT_PLANNED,
                    closedAt = now.minus(Duration.ofDays(1)),
                ),
                now,
            )

        assertThat(result).isInstanceOf(Placement.Skipped::class.java)
    }

    @Test
    fun `skips an issue with two product labels and names both of them`() {
        val reason = skipReason(issue(labels = listOf("lanes:request", "product-lanes", "product-undercurrent")))

        assertThat(reason).contains("product-lanes").contains("product-undercurrent")
    }

    @Test
    fun `skips an issue with no lanes request label and names the label to add`() {
        val reason = skipReason(issue(labels = listOf("product-lanes")))

        assertThat(reason).contains("lanes:request")
    }

    @Test
    fun `skips an issue whose only product label is product-none`() {
        val reason = skipReason(issue(labels = listOf("lanes:request", "product-none")))

        assertThat(reason).contains("product-none")
    }

    @Test
    fun `names a request by its product and its issue number, and takes its title and link`() {
        val request = placed(issue(number = 8447))

        assertThat(request.product).isEqualTo("lanes")
        assertThat(request.key).isEqualTo("lanes-8447")
        assertThat(request.title).isEqualTo("Issue 8447")
        assertThat(request.link).isEqualTo("https://github.com/corekraft/kore/issues/8447")
    }

    @Test
    fun `skips a closed issue with no close time, because the live window cannot be checked`() {
        val reason =
            skipReason(
                issue(state = IssueState.CLOSED, stateReason = StateReason.COMPLETED, closedAt = null),
            )

        assertThat(reason).contains("no close time").contains("reopen it")
    }

    @Test
    fun `puts an issue closed as completed exactly 7 days ago on live`() {
        val closed = now.minus(Duration.ofDays(7))

        val request =
            placed(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    closedAt = closed,
                    closedSubIssues = 1,
                ),
            )

        assertThat(request.station).isEqualTo(Station.LIVE)
    }

    @Test
    fun `leaves out an issue closed as completed 7 days and 1 second ago`() {
        val reason =
            skipReason(
                issue(
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    closedAt = now.minus(Duration.ofDays(7)).minusSeconds(1),
                ),
            )

        assertThat(reason).contains("more than 7 days ago")
    }

    @Test
    fun `names a skipped issue by its title and its link`() {
        val reason = skipReason(issue(labels = listOf("product-lanes")))

        assertThat(reason)
            .contains("\"Issue 8447\"")
            .contains("https://github.com/corekraft/kore/issues/8447")
    }
}
