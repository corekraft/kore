package dev.kore.lanes.queues

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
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

        assertThat(outcome).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(12, 11))))
        assertThat(store.entries()).containsExactly(QueueEntry("alpha", listOf(12, 11), "order alpha", key = "key-1", version = 0))
    }

    @Test
    fun `answers a repeat of a completed key as repeated and writes no second entry`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        val repeat = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(repeat).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11))))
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
        assertThat(board.readQueue("alpha")).isEqualTo(ProductQueue("alpha", emptyList()))
    }

    @Test
    fun `keeps the key of a repeat of the same leaves and reason without adding a version`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)
        val unchanged = board.orderQueue("key-2", "alpha", listOf(12, 11), "order alpha", 1)
        val next = board.orderQueue("key-3", "alpha", listOf(11, 12), "new order", 1)

        assertThat(unchanged).isEqualTo(SetQueueOutcome.Unchanged(ProductQueue("alpha", listOf(12, 11))))
        assertThat(next).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12))))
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

        assertThat(late).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11))))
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
    fun `answers each unreadable leaf code with its own next step and no port message`() {
        val codes = listOf("credential-absent", "github-unavailable", "not-enabled", "issue-not-found")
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
        assertThat(nextSteps[1]).contains("later")
        assertThat(nextSteps[2]).contains("lanes-claims").contains("proof")
        assertThat(nextSteps[3]).contains("leaf number").contains("must exist on GitHub")
            .contains("product label of this product")
    }

    private fun controller(queueBoard: QueueBoard = board): QueuesController {
        val authorizer = FakeAuthorizer()
        authorizer.grant("token", "alpha-envoy/lead", setOf("order-queue"))
        return QueuesController(
            board = queueBoard,
            envoys = EnvoyOf(mapOf("alpha" to "alpha-envoy/lead")),
            gate = BearerGate(authorizer),
            flags = { flagName -> flagName == "lanes-weights" },
        )
    }
}
