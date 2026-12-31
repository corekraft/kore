package dev.kore.lanes.queues

import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubResult
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class QueueViewTest {
    @Test
    fun `shows a new open leaf after the ordered leaves`() {
        val product = "alpha-order"
        val github = FakeGitHubPort()
        github.hold(11, labels = listOf("product-$product", "shape:impl", "rank:now"))
        github.hold(12, labels = listOf("product-$product", "shape:impl", "rank:now"))
        github.hold(13, labels = listOf("product-$product", "shape:impl", "rank:now"))
        val order = FakeQueueOrder().apply { hold(product, listOf(12, 11)) }

        val answer = done(QueueView(order, github).read(product))

        assertThat(answer.leaves).containsExactly(12, 11, 13)
        assertThat(answer.missingLabels).isEmpty()
    }

    @Test
    fun `uses the ordered leaves of the caller instead of reading the order again`() {
        val product = "alpha-snapshot"
        val github = FakeGitHubPort()
        github.hold(11, labels = listOf("product-$product", "shape:impl", "rank:now"))
        github.hold(12, labels = listOf("product-$product", "shape:impl", "rank:now"))
        val order = FakeQueueOrder().apply { hold(product, listOf(11, 12)) }

        val answer = done(QueueView(order, github).read(product, orderedLeaves = listOf(12, 11)))

        assertThat(answer.leaves).containsExactly(12, 11)
    }

    @Test
    fun `names an open leaf with no shape label as missing shape`() {
        val product = "alpha-missing-shape"
        val github = FakeGitHubPort()
        github.hold(101, labels = listOf("product-$product", "rank:now"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).containsExactly(MissingLabel(101, listOf("shape")))
    }

    @Test
    fun `names an open leaf with no rank label as missing rank`() {
        val product = "alpha-missing-rank"
        val github = FakeGitHubPort()
        github.hold(102, labels = listOf("product-$product", "shape:impl"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).containsExactly(MissingLabel(102, listOf("rank")))
    }

    @Test
    fun `needs no rank label for an issue of the kind map`() {
        val product = "alpha-map"
        val github = FakeGitHubPort()
        github.hold(103, labels = listOf("product-$product", "shape:impl", "wayfinder:map"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).isEmpty()
    }

    @Test
    fun `needs no rank label for an issue of the kind spec`() {
        val product = "alpha-spec"
        val github = FakeGitHubPort()
        github.hold(104, labels = listOf("product-$product", "shape:impl", "spec"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).isEmpty()
    }

    @Test
    fun `needs no rank label for an issue of the kind tracking`() {
        val product = "alpha-tracking"
        val github = FakeGitHubPort()
        github.hold(105, labels = listOf("product-$product", "shape:impl", "tracking"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).isEmpty()
    }

    @Test
    fun `keeps an issue with both labels out of the missing list`() {
        val product = "alpha-both"
        val github = FakeGitHubPort()
        github.hold(106, labels = listOf("product-$product", "shape:impl", "rank:now"))

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.missingLabels).isEmpty()
    }

    @Test
    fun `names the missing label of an open leaf from the list, with no read of that issue`() {
        val product = "alpha-list-labels"
        val github = FakeGitHubPort()
        github.hold(107, labels = listOf("product-$product", "rank:now"))
        github.refuseIssue("issue-read-refused")

        val answer = done(QueueView(FakeQueueOrder(), github).read(product))

        assertThat(answer.leaves).containsExactly(107)
        assertThat(answer.missingLabels).containsExactly(MissingLabel(107, listOf("shape")))
    }

    private fun done(result: GitHubResult<QueueAnswer>): QueueAnswer =
        (result as? GitHubResult.Done)?.value
            ?: error("The unit refused the read: ${(result as GitHubResult.Refused).code}")
}
