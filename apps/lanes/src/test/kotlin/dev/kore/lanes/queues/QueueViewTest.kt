package dev.kore.lanes.queues

import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.OpenLeaf
import java.time.Duration
import java.time.Instant
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class QueueViewTest {
    private val START: Instant = Instant.parse("2027-01-01T00:00:00Z")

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
    fun `reads GitHub one time for two calls in five minutes and shows the age of the round on the second`() {
        val product = "alpha-round"
        val github = CountingGitHubPort(holdingOneLeafOf(product))
        val clock = SteppedClock(START)
        val view = QueueView(FakeQueueOrder(), github, now = clock::now)

        val first = done(view.read(product))
        val readsAfterFirst = github.reads
        clock.advance(Duration.ofSeconds(30))
        val second = done(view.read(product))

        assertThat(readsAfterFirst).isGreaterThan(0)
        assertThat(github.reads).isEqualTo(readsAfterFirst)
        assertThat(first.roundAgeSeconds).isEqualTo(0L)
        assertThat(second.roundAgeSeconds).isEqualTo(30L)
        assertThat(second.leaves).isEqualTo(first.leaves)
    }

    @Test
    fun `reads GitHub again once the round is five minutes old`() {
        val product = "alpha-round-old"
        val github = CountingGitHubPort(holdingOneLeafOf(product))
        val clock = SteppedClock(START)
        val view = QueueView(FakeQueueOrder(), github, now = clock::now)

        view.read(product)
        clock.advance(Duration.ofMinutes(5))
        val later = done(view.read(product))

        assertThat(github.openLeavesReads).isEqualTo(2)
        assertThat(later.roundAgeSeconds).isEqualTo(0L)
    }

    @Test
    fun `keeps no refused read, so the next call reads GitHub again and holds no empty queue`() {
        val product = "alpha-refused-round"
        val fake = FakeGitHubPort()
        fake.hold(31, labels = listOf("product-$product", "shape:impl", "rank:now"))
        fake.refuseOpenLeaves("github-unavailable")
        val github = CountingGitHubPort(fake)
        val view = QueueView(FakeQueueOrder(), github, now = SteppedClock(START)::now)

        val refused = view.read(product)

        assertThat(refused).isInstanceOf(GitHubResult.Refused::class.java)
        assertThat((refused as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        fake.reset()
        fake.hold(31, labels = listOf("product-$product", "shape:impl", "rank:now"))
        val answer = done(view.read(product))

        assertThat(github.openLeavesReads).isEqualTo(2)
        assertThat(answer.leaves).containsExactly(31)
    }

    @Test
    fun `answers a read of one product while a slow GitHub read of another product is still waiting`() {
        val slow = "alpha-slow"
        val quick = "alpha-quick"
        val fake = FakeGitHubPort()
        fake.hold(51, labels = listOf("product-$quick", "shape:impl", "rank:now"))
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val github = object : GitHubPort by fake {
            override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
                if (productSlug == slow) {
                    entered.countDown()
                    release.await(10, TimeUnit.SECONDS)
                }
                return fake.openLeaves(productSlug)
            }
        }
        val view = QueueView(FakeQueueOrder(), github, now = SteppedClock(START)::now)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val slowRead = pool.submit(Callable { view.read(slow) })
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue()

            val quickRead = pool.submit(Callable { view.read(quick) })
            val answer = done(quickRead.get(5, TimeUnit.SECONDS))

            assertThat(answer.leaves).containsExactly(51)
            assertThat(slowRead.isDone).isFalse()
        } finally {
            release.countDown()
            pool.shutdownNow()
        }
    }

    @Test
    fun `takes the round age when the caller gets the slot lock, not when it started waiting`() {
        val product = "alpha-lock-clock"
        val fake = holdingOneLeafOf(product)
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val github = object : GitHubPort by fake {
            override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
                entered.countDown()
                release.await(10, TimeUnit.SECONDS)
                return fake.openLeaves(productSlug)
            }
        }
        val clock = SteppedClock(START)
        val view = QueueView(FakeQueueOrder(), github, now = clock::now)
        val holder = Executors.newSingleThreadExecutor()
        val waitingAnswer = AtomicReference<GitHubResult<QueueAnswer>>()
        val waiter = Thread { waitingAnswer.set(view.read(product)) }
        try {
            holder.submit(Callable { view.read(product) })
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue()

            waiter.start()
            awaitBlocked(waiter)
            clock.advance(Duration.ofSeconds(10))
            release.countDown()
            waiter.join(5_000)

            val answer = done(waitingAnswer.get())
            assertThat(answer.roundAgeSeconds).isEqualTo(10L)
        } finally {
            release.countDown()
            holder.shutdownNow()
        }
    }

    private fun awaitBlocked(thread: Thread) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (thread.state != Thread.State.BLOCKED) {
            check(System.nanoTime() < deadline) {
                "The waiting read did not reach the slot lock within 5 seconds. Check that QueueView.read waits on the slot before it reads the clock."
            }
            Thread.sleep(1)
        }
    }

    private fun holdingOneLeafOf(product: String): FakeGitHubPort {
        val fake = FakeGitHubPort()
        fake.hold(41, labels = listOf("product-$product", "shape:impl", "rank:now"))
        return fake
    }

    private class CountingGitHubPort(private val inner: GitHubPort) : GitHubPort by inner {
        var openLeavesReads = 0
        var reads = 0

        override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
            openLeavesReads += 1
            reads += 1
            return inner.openLeaves(productSlug)
        }

        override fun issue(number: Int): GitHubResult<IssueView> {
            reads += 1
            return inner.issue(number)
        }
    }

    private class SteppedClock(private var instant: Instant) {
        fun now(): Instant = instant

        fun advance(by: Duration) {
            instant = instant.plus(by)
        }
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
