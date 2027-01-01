package dev.kore.lanes.line

import dev.kore.lanes.github.IssueState
import dev.kore.lanes.push.SourceBlocker
import java.time.Duration
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class BlockedByReaderTest {
    private val start: Instant = Instant.parse("2026-12-25T10:00:00Z")

    private fun subIssue(
        number: Int,
        blockedBy: Int = 1,
        totalBlockedBy: Int = blockedBy,
    ) =
        LineSubIssue(
            number = number,
            title = "Sub-issue $number",
            link = "https://github.com/corekraft/kore/issues/$number",
            state = IssueState.OPEN,
            blockedBy = blockedBy,
            totalBlockedBy = totalBlockedBy,
        )

    private fun blockerJson(
        number: Int,
        labels: List<String>,
        state: String = "open",
        title: String = "Blocker $number",
    ) =
        """{"number":$number,"title":"$title","html_url":"https://github.com/corekraft/kore/issues/$number","state":"$state","labels":[${labels.joinToString(",") { """{"name":"$it"}""" }}]}"""

    private fun blockerPath(number: Int) = "issues/$number/dependencies/blocked_by?per_page=100"

    private fun restWith(blockers: (Int) -> String): FakeLineRest =
        FakeLineRest { path ->
            val match = Regex("""^issues/(\d+)/dependencies/blocked_by\?per_page=100$""").matchEntire(path)
                ?: return@FakeLineRest FakeLineRest.refused("unexpected-call", "Unexpected GET $path")
            FakeLineRest.done(blockers(match.groupValues[1].toInt()))
        }

    @Test
    fun `shows an open blocker of another product with the blocked sub-issue title and link`() {
        val rest = restWith { number -> "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]" }

        val result =
            BlockedByReader(rest).read(start, mapOf("lanes" to listOf(subIssue(101))))

        assertThat(result["lanes"]).containsExactly(
            SourceBlocker(
                title = "Sub-issue 101",
                link = "https://github.com/corekraft/kore/issues/101",
                blockerLink = "https://github.com/corekraft/kore/issues/8101",
                blockerProduct = "undercurrent",
            ),
        )
        assertThat(rest.paths).containsExactly(blockerPath(101))
    }

    @Test
    fun `hides a blocker of the same product, a closed blocker and a blocker with no other product label`() {
        val rest =
            restWith {
                "[" +
                    blockerJson(8001, listOf("product-lanes"), title = "Same product") + "," +
                    blockerJson(8002, listOf("product-undercurrent"), state = "closed", title = "Closed") + "," +
                    blockerJson(8003, listOf("product-none"), title = "No product") +
                    "]"
            }

        val result =
            BlockedByReader(rest).read(start, mapOf("lanes" to listOf(subIssue(101))))

        assertThat(result["lanes"]).isEmpty()
        assertThat(rest.paths).containsExactly(blockerPath(101))
    }

    @Test
    fun `gives the lanes product the calls first and no blocker list to a product whose blocked sub-issue is unread`() {
        val lanesSubIssues = (101..114).map { subIssue(it) }
        val undercurrentSubIssues = listOf(subIssue(201), subIssue(202))
        val rest =
            restWith { number ->
                val blockerProduct = if (number in 101..114) "undercurrent" else "lanes"
                "[${blockerJson(8000 + number, listOf("product-$blockerProduct"))}]"
            }

        val result =
            BlockedByReader(rest).read(
                start,
                linkedMapOf(
                    "undercurrent" to undercurrentSubIssues,
                    "lanes" to lanesSubIssues,
                ),
            )

        assertThat(rest.paths).hasSize(15)
        assertThat(rest.paths.first()).isEqualTo(blockerPath(101))
        assertThat(rest.paths.last()).isEqualTo(blockerPath(201))
        assertThat(result["lanes"]).hasSize(14)
        assertThat(result["undercurrent"]).isNull()
    }

    @Test
    fun `one hour makes at most 15 blocked-by calls and the next hour makes 15 again`() {
        val rest = restWith { number -> "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]" }
        val reader = BlockedByReader(rest)
        val subIssues = (101..120).map { subIssue(it) }
        val products = mapOf("lanes" to subIssues)

        val first = reader.read(start, products)
        assertThat(rest.paths).hasSize(15)
        assertThat(first["lanes"]).isNull()

        val afterFiftyNine = reader.read(start.plus(Duration.ofMinutes(59)), products)
        assertThat(rest.paths).hasSize(15)
        assertThat(afterFiftyNine["lanes"]).isNull()

        val afterSixty = reader.read(start.plus(Duration.ofMinutes(60)), products)
        assertThat(rest.paths).hasSize(30)
        assertThat(afterSixty["lanes"]).hasSize(20)
        assertThat(rest.paths.drop(15).toSet()).hasSize(15)
        assertThat(rest.paths.drop(15).map { Regex("""issues/(\d+)/""").find(it)!!.groupValues[1].toInt() })
            .containsExactly(116, 117, 118, 119, 120, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110)
    }

    @ParameterizedTest
    @ValueSource(strings = ["blocked_by", "total_blocked_by"])
    fun `reads a link again first when either dependency count changes`(changedCount: String) {
        val rest = restWith { number -> "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]" }
        fun subIssues(changed: Pair<Int, Int>) =
            (101..115).map { number ->
                when (number) {
                    101 -> subIssue(number, 1, 1)
                    115 -> subIssue(number, changed.first, changed.second)
                    else -> subIssue(number)
                }
            }
        val reader = BlockedByReader(rest)
        reader.read(start, mapOf("lanes" to subIssues(1 to 1)))
        assertThat(rest.paths).hasSize(15)
        val changed = if (changedCount == "blocked_by") 2 to 2 else 1 to 2

        val second = reader.read(start.plus(Duration.ofMinutes(60)), mapOf("lanes" to subIssues(changed)))

        assertThat(rest.paths).hasSize(30)
        assertThat(rest.paths[15]).isEqualTo(blockerPath(115))
        assertThat(rest.paths.drop(15).toSet())
            .containsExactlyInAnyOrderElementsOf((101..115).map { blockerPath(it) })
        assertThat(second["lanes"]).hasSize(15)
    }

    @Test
    fun `gives no blocker list when a dependency count changed and the new read was refused or did not fit in 15 calls`() {
        val blockers: (Int) -> String = { number -> "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]" }
        val base = restWith(blockers)
        var refusing = false
        val refusalRest = FakeLineRest { path -> if (refusing) FakeLineRest.refused() else base.get(path) }
        val refusedReader = BlockedByReader(refusalRest)
        assertThat(refusedReader.read(start, mapOf("lanes" to listOf(subIssue(101, 1, 1))))["lanes"]).hasSize(1)
        refusing = true

        val afterRefusal =
            refusedReader.read(start.plus(Duration.ofMinutes(60)), mapOf("lanes" to listOf(subIssue(101, 2, 2))))

        assertThat(afterRefusal["lanes"]).isNull()

        val budgetRest = restWith(blockers)
        val budgetReader = BlockedByReader(budgetRest)
        budgetReader.read(start, mapOf("lanes" to listOf(subIssue(101, 1, 1))))
        val changedPlusFifteen = (102..116).map { subIssue(it, 1, 1) } + subIssue(101, 2, 2)

        val afterBudget =
            budgetReader.read(start.plus(Duration.ofMinutes(60)), mapOf("lanes" to changedPlusFifteen))

        assertThat(budgetRest.paths).hasSize(16)
        assertThat(afterBudget["lanes"]).isNull()
    }

    @Test
    fun `reads a good sub-issue behind fifteen failing ones by the second hour and keeps a failed one not known`() {
        val good = 116
        val rest =
            FakeLineRest { path ->
                val match = Regex("""^issues/(\d+)/dependencies/blocked_by\?per_page=100$""").matchEntire(path)
                    ?: return@FakeLineRest FakeLineRest.refused("unexpected-call", "Unexpected GET $path")
                val number = match.groupValues[1].toInt()
                if (number == good) {
                    FakeLineRest.done("[${blockerJson(9000 + number, listOf("product-undercurrent"))}]")
                } else {
                    FakeLineRest.refused("line-blockers-refused", "GitHub refused GET $path")
                }
            }
        val reader = BlockedByReader(rest)
        val products = mapOf("lanes" to (101..116).map { subIssue(it) })

        val first = reader.read(start, products)
        assertThat(rest.paths).hasSize(15)
        assertThat(first["lanes"]).isNull()

        val second = reader.read(start.plus(Duration.ofMinutes(60)), products)
        assertThat(rest.paths).hasSize(30)
        assertThat(rest.paths.drop(15)).contains(blockerPath(good))
        assertThat(second["lanes"]).isNull()
    }

    @Test
    fun `reads an unchanged link again with spare budget`() {
        val rest = restWith { number -> "[${blockerJson(8000 + number, listOf("product-undercurrent"))}]" }
        val reader = BlockedByReader(rest)
        val products = mapOf("lanes" to listOf(subIssue(101)))

        reader.read(start, products)
        reader.read(start.plus(Duration.ofMinutes(60)), products)

        assertThat(rest.paths).containsExactly(blockerPath(101), blockerPath(101))
    }
}
