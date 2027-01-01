package dev.kore.lanes.queues

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.OpenLeaf
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.FakeAuthorizer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.http.HttpStatus

class QueueBoardTest {
    private val store = InMemoryQueueStore()
    private val leaves = LeafProducts { leaf ->
        when (leaf) {
            11, 12 -> LeafProduct.Labelled("alpha")
            21 -> LeafProduct.Labelled("beta")
            else -> LeafProduct.NoLabel
        }
    }
    private val board = QueueBoard(store, leaves)

    @Test
    fun `orders the queue of a product at version 0 and reports the ordered leaves`() {
        val outcome = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(outcome).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(12, 11), 1)))
        assertThat(store.entries()).containsExactly(QueueEntry("alpha", listOf(12, 11), "order alpha", key = "key-1", version = 0))
    }

    @Test
    fun `answers a repeat of a completed key as repeated and writes no second entry`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        val repeat = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(repeat).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11), 1)))
        assertThat(store.entries()).hasSize(1)
    }

    @Test
    fun `refuses a leaf of another product as a foreign leaf and writes nothing`() {
        val outcome = board.orderQueue("key-1", "alpha", listOf(12, 21), "order alpha", 0)

        assertThat(outcome).isEqualTo(SetQueueOutcome.ForeignLeaf(leaf = 21, leafProduct = "beta"))
        assertThat(store.entries()).isEmpty()
    }

    @Test
    fun `reports an empty queue when the product is not yet ordered`() {
        assertThat(board.readQueue("alpha")).isEqualTo(ProductQueue("alpha", emptyList(), 0))
    }

    @Test
    fun `gives the version on GET and stores an order that sends that version`() {
        val authorizer = FakeAuthorizer()
        authorizer.grant("token", "alpha-envoy/lead", setOf("order-queue", "read"))
        val queuedController = QueuesController(
            board = board,
            queueView = QueueView(
                object : QueueOrder {
                    override fun orderedLeaves(product: String): List<Int> = board.readQueue(product).leaves
                },
                FakeGitHubPort(),
            ),
            envoys = EnvoyOf(mapOf("alpha" to "alpha-envoy/lead")),
            gate = BearerGate(authorizer),
            flags = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" },
        )

        val empty = queuedController.readQueue(product = "alpha", authorization = "Bearer token")
        assertThat(empty.statusCode).isEqualTo(HttpStatus.OK)
        val emptyQueue = empty.body as QueueReadResponse
        assertThat(emptyQueue).isEqualTo(QueueReadResponse("alpha", emptyList(), 0, emptyList(), 0L))

        val first = queuedController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-1",
            body = """{"leaves":[12,11],"reason":"order alpha","version":${emptyQueue.version}}""",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(first.body).isEqualTo(ProductQueue("alpha", listOf(12, 11), 1))

        val read = queuedController.readQueue(product = "alpha", authorization = "Bearer token")
        assertThat(read.statusCode).isEqualTo(HttpStatus.OK)
        val current = read.body as QueueReadResponse
        assertThat(current).usingRecursiveComparison().ignoringFields("roundAgeSeconds")
            .isEqualTo(QueueReadResponse("alpha", listOf(12, 11), 1, emptyList(), 0L))
        assertThat(current.roundAgeSeconds).isBetween(0L, 300L)

        val second = queuedController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-2",
            body = """{"leaves":[11,12],"reason":"new order","version":${current.version}}""",
        )
        assertThat(second.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(second.body).isEqualTo(ProductQueue("alpha", listOf(11, 12), 2))
        assertThat(store.entries().map { it.leaves }).containsExactly(listOf(12, 11), listOf(11, 12))
    }

    @Test
    fun `keeps the key of a repeat of the same leaves and reason without adding a version`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)
        val unchanged = board.orderQueue("key-2", "alpha", listOf(12, 11), "order alpha", 1)
        val next = board.orderQueue("key-3", "alpha", listOf(11, 12), "new order", 1)
        val late = board.orderQueue("key-2", "alpha", listOf(12, 11), "order alpha", 1)

        assertThat(unchanged).isEqualTo(SetQueueOutcome.Unchanged(ProductQueue("alpha", listOf(12, 11), 1)))
        assertThat(next).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12), 2)))
        assertThat(late).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11), 1)))
        assertThat(store.entries().count { it.changed }).isEqualTo(2)
    }

    @Test
    fun `refuses a reused key with other content and writes no second order`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        val reused = board.orderQueue("key-1", "alpha", listOf(11, 12), "another order", 1)

        assertThat(reused).isEqualTo(SetQueueOutcome.KeyReused)
        assertThat(store.entries()).hasSize(1)
    }

    @Test
    fun `answers a late repeat of a completed key after a newer order with the result of its own request`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)
        board.orderQueue("key-2", "alpha", listOf(11, 12), "new order", 1)

        val late = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(late).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11), 1)))
        assertThat(store.entries()).hasSize(2)
    }

    @Test
    fun `answers 400 with bad-request when the Idempotency-Key header is absent`() {
        val response = controller().orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = null,
            body = """{"leaves":[11],"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("Idempotency-Key")
        assertThat(store.entries()).isEmpty()
    }

    @Test
    fun `answers 400 with bad-request when the body has no leaves`() {
        val response = controller().orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-1",
            body = """{"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("leaves")
        assertThat(store.entries()).isEmpty()
    }

    @Test
    fun `stores nothing and returns the refusal when GitHub cannot read the product label of a leaf`() {
        val refusal = GitHubResult.Refused(
            code = "credential-absent",
            message = "The GitHub credential lanes-github is absent, so Lanes refuses this GitHub call. Set lanes-github, then restart the service.",
        )
        val port = mock(GitHubPort::class.java)
        given(port.issue(11)).willReturn(refusal)
        val refusingStore = InMemoryQueueStore()
        val refusingBoard = QueueBoard(refusingStore, GitHubLeafProducts(port))

        val outcome = refusingBoard.orderQueue("key-1", "alpha", listOf(11), "order alpha", 0)

        assertThat(outcome).isEqualTo(
            SetQueueOutcome.LeafUnreadable(leaf = 11, code = refusal.code, message = refusal.message),
        )
        assertThat(refusingStore.entries()).isEmpty()
    }

    @Test
    fun `answers 503 with the cause and the fix when GitHub cannot read the product label of a leaf`() {
        val refusal = GitHubResult.Refused(
            code = "credential-absent",
            message = "The GitHub credential lanes-github is absent, so Lanes refuses this GitHub call. Set lanes-github, then restart the service.",
        )
        val port = mock(GitHubPort::class.java)
        given(port.issue(11)).willReturn(refusal)
        val refusingStore = InMemoryQueueStore()
        val refusingController = controller(QueueBoard(refusingStore, GitHubLeafProducts(port)))

        val response = refusingController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-1",
            body = """{"leaves":[11],"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("credential-absent")
        assertThat(error.message).contains("leaf 11").doesNotContain(refusal.message)
        assertThat(error.next).contains("credential").contains("restart")
        assertThat(refusingStore.entries()).isEmpty()
    }

    @Test
    fun `answers 503 with the github-unavailable text that covers no answer, a server error and a rate limit`() {
        val refusal = GitHubResult.Refused(
            code = "github-unavailable",
            message = "GitHub answered 403 to GET /repos/corekraft/kore/issues/11.",
        )
        val port = mock(GitHubPort::class.java)
        given(port.issue(11)).willReturn(refusal)
        val refusingStore = InMemoryQueueStore()
        val refusingController = controller(QueueBoard(refusingStore, GitHubLeafProducts(port)))

        val response = refusingController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-unavailable",
            body = """{"leaves":[11],"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("github-unavailable")
        assertThat(error.message).contains("leaf 11").contains("no answer").contains("server error")
            .contains("rate-limited").contains("refused the read")
            .doesNotContain(refusal.message)
        assertThat(error.next).contains("lanes-github").contains("leaf 11").contains("later")
        assertThat(refusingStore.entries()).isEmpty()
    }

    @Test
    fun `answers 503 with a Lanes-written too-many-blockers message and next step`() {
        val refusal = GitHubResult.Refused(
            code = "too-many-blockers",
            message = "Issue 11 has 100 blockers, the most one page holds, so the list may be cut short.",
        )
        val port = mock(GitHubPort::class.java)
        given(port.issue(11)).willReturn(refusal)
        val refusingStore = InMemoryQueueStore()
        val refusingController = controller(QueueBoard(refusingStore, GitHubLeafProducts(port)))

        val response = refusingController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-blockers",
            body = """{"leaves":[11],"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("too-many-blockers")
        assertThat(error.message).contains("leaf 11").contains("blockers")
            .doesNotContain(refusal.message)
        assertThat(error.next).contains("blockers").contains("leaf 11").doesNotContain(refusal.message)
        assertThat(refusingStore.entries()).isEmpty()
    }

    @Test
    fun `refuses not-enabled before reading any leaf label while lanes-claims is off`() {
        var reads = 0
        val leafProducts = LeafProducts { leaf ->
            reads += 1
            LeafProduct.Labelled("alpha")
        }
        val refusingStore = InMemoryQueueStore()
        val refusingController = controller(
            QueueBoard(refusingStore, leafProducts),
            flags = { flagName -> flagName == "lanes-weights" },
        )

        val response = refusingController.orderQueue(
            product = "alpha",
            authorization = "Bearer token",
            idempotencyKey = "key-claims-off",
            body = """{"leaves":[11],"reason":"order alpha","version":0}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("not-enabled")
        assertThat(error.message).contains("lanes-claims").contains("proof")
        assertThat(error.next).contains("lanes-claims").contains("proof")
        assertThat(reads).isZero()
        assertThat(refusingStore.entries()).isEmpty()
    }

    @Test
    fun `answers each unreadable leaf code with its own next step and no port message`() {
        val codes = listOf("credential-absent", "github-unavailable", "not-enabled", "issue-not-found", "too-many-blockers")
        val nextSteps = codes.map { code ->
            val refusal = GitHubResult.Refused(code = code, message = "The test fake refused leaf 11.")
            val port = mock(GitHubPort::class.java)
            given(port.issue(11)).willReturn(refusal)
            val refusingStore = InMemoryQueueStore()
            val refusingController = controller(QueueBoard(refusingStore, GitHubLeafProducts(port)))

            val response = refusingController.orderQueue(
                product = "alpha",
                authorization = "Bearer token",
                idempotencyKey = "key-$code",
                body = """{"leaves":[11],"reason":"order alpha","version":0}""",
            )

            assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
            val error = response.body as ErrorBody
            assertThat(error.code).isEqualTo(code)
            assertThat(error.message).contains("Lanes could not read the product label of leaf 11")
                .doesNotContain(refusal.message)
            assertThat(refusingStore.entries()).isEmpty()
            error.next
        }

        assertThat(nextSteps.distinct()).hasSize(codes.size)
        assertThat(nextSteps[0]).contains("credential").contains("restart")
        assertThat(nextSteps[1]).contains("lanes-github").contains("leaf 11").contains("later")
        assertThat(nextSteps[2]).contains("lanes-claims").contains("proof")
        assertThat(nextSteps[3]).contains("leaf number").contains("must exist on GitHub")
            .contains("product label of this product")
        assertThat(nextSteps[4]).contains("blockers").contains("leaf 11")
    }

    @Test
    fun `a caller without a credential cannot push out the kept round of a product with a credential`() {
        val fake = FakeGitHubPort()
        fake.hold(41, labels = listOf("product-alpha", "shape:impl", "rank:now"))
        var openLeavesReads = 0
        val github = object : GitHubPort by fake {
            override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
                openLeavesReads += 1
                return fake.openLeaves(productSlug)
            }
        }
        val authorizer = FakeAuthorizer()
        authorizer.grant("token", "alpha-envoy/lead", setOf("read"))
        val readController = QueuesController(
            board = board,
            queueView = QueueView(FakeQueueOrder(), github),
            envoys = EnvoyOf(emptyMap()),
            gate = BearerGate(authorizer),
            flags = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" },
        )

        readController.readQueue(product = "alpha", authorization = "Bearer token")
        assertThat(openLeavesReads).isEqualTo(1)

        for (index in 1..QueueView.MAX_KEPT_ROUNDS + 5) {
            val refused = readController.readQueue(product = "probe-$index", authorization = null)
            assertThat(refused.statusCode).isEqualTo(HttpStatus.UNAUTHORIZED)
        }

        readController.readQueue(product = "alpha", authorization = "Bearer token")
        assertThat(openLeavesReads).isEqualTo(1)
    }

    private fun controller(
        queueBoard: QueueBoard = board,
        flags: FlagSource = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" },
    ): QueuesController {
        val authorizer = FakeAuthorizer()
        authorizer.grant("token", "alpha-envoy/lead", setOf("order-queue"))
        return QueuesController(
            board = queueBoard,
            queueView = QueueView(
                object : QueueOrder {
                    override fun orderedLeaves(product: String): List<Int> = queueBoard.readQueue(product).leaves
                },
                FakeGitHubPort(),
            ),
            envoys = EnvoyOf(mapOf("alpha" to "alpha-envoy/lead")),
            gate = BearerGate(authorizer),
            flags = flags,
        )
    }
}
