package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.OpenLeaf
import dev.kore.lanes.github.PullRequestView
import dev.kore.lanes.queues.FakeQueueOrder
import dev.kore.lanes.queues.InMemoryQueueStore
import dev.kore.lanes.queues.LeafProduct
import dev.kore.lanes.queues.LeafProducts
import dev.kore.lanes.queues.QueueBoard
import dev.kore.lanes.queues.QueueOrder
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.weights.FakeLastGrantTimes
import dev.kore.lanes.weights.InMemoryWeightStore
import dev.kore.lanes.weights.OpenClaimCounter
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyInt
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity

class NextClaimControllerTest {
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val store = mock(ClaimStore::class.java)
    private val weights = InMemoryWeightStore()
    private val openClaims = mock(OpenClaimCounter::class.java)
    private val queueOrder = FakeQueueOrder()
    private val lastGrantTimes = FakeLastGrantTimes()
    private val port = FakeGitHubPort()
    private val gate = mock(BearerGate::class.java)
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" }
    private val controller =
        NextClaimController(storeProvider, weights, openClaims, queueOrder, lastGrantTimes, port, gate, flagOn)

    @Test
    fun `returns 201 and opens a claim on the first eligible leaf of the chosen product's queue`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        weights.append(WeightEntry("beta", 1, "test"))
        port.hold(10, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"), openBlockers = listOf(15))
        port.hold(15, state = IssueState.OPEN)
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(10, 11))
        wire()
        val claim = claim(key = "c-1", leaf = 11)
        openAnswers(claim)

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-first-eligible",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `POST next-claim gives leaf 12 first when the product queue stores 12 then 11`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        val board = QueueBoard(
            InMemoryQueueStore(),
            LeafProducts { leaf ->
                when (leaf) {
                    11, 12 -> LeafProduct.Labelled("alpha")
                    else -> LeafProduct.NoLabel
                }
            },
        )
        board.orderQueue("order-1", "alpha", listOf(12, 11), "lead order", 0)
        val wiredController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                NextClaimConfiguration().queueOrder(board),
                lastGrantTimes,
                port,
                gate,
                flagOn,
            )
        wire()
        val claim = claim(key = "c-12", leaf = 12)
        openAnswers(claim)

        val response = wiredController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-queue-order",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `answers 409 leaf-already-claimed to a repeat of its key after a race and 200 with the open claim of its sandbox for a new key`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        val realStore = storeOn()
        val racingOrder = object : QueueOrder {
            private var raced = false

            override fun orderedLeaves(product: String): List<Int> {
                if (!raced) {
                    raced = true
                    realStore.open(12, "sbx-2", Role.WORKER, "key-race-holder", "test-user", "alpha")
                    realStore.open(11, "sbx-1", Role.WORKER, "key-race-other", "test-user", "alpha")
                }
                return listOf(12, 11)
            }
        }
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)
        val racingController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                racingOrder,
                lastGrantTimes,
                port,
                gate,
                flagOn,
            )

        val first = racingController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-race-refused",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((first.body as ErrorBody).code).isEqualTo("leaf-already-claimed")

        val second = racingController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-race-refused",
        )
        assertThat(second.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = second.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.message).isEqualTo("Another claim holds this leaf")
        assertThat(error.next).isEqualTo("Call POST /next-claim again with a new Idempotency-Key, which skips claimed leaves.")

        val next = racingController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-race-new",
        )
        assertThat(next.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(next.body).isEqualTo(realStore.byRequest("key-race-other"))
    }

    @Test
    fun `answers 409 leaf-already-claimed when another holder holds the open claim of this sandbox`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        wire()
        given(store.list(ClaimFilter(open = true)))
            .willReturn(listOf(claim(key = "c-1", leaf = 11).copy(holder = "other-holder")))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-other-holder-sandbox",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.message).isEqualTo("Another holder holds the open claim of sandbox `sbx-1`")
        assertThat(error.next)
            .isEqualTo(
                "Use another sandbox with a new Idempotency-Key, or ask that holder to give the claim back with " +
                    "`POST /claims/{key}/give-back` and then send the request again with a new Idempotency-Key. " +
                    "Lanes keeps this refusal for the Idempotency-Key, so the same key gets this 409 again after the give-back, " +
                    "and the same key with another sandbox gets 409 request-id-reused.",
            )
        verify(store).recordLeafAlreadyClaimed(
            11,
            "sbx-1",
            Role.WORKER,
            "key-other-holder-sandbox",
            "test-user",
            "alpha",
            ClaimRefusal.SANDBOX_HELD_BY_ANOTHER,
        )
    }

    @Test
    fun `replays the sandbox-held-by-another 409 body for a repeat and after the holder gives the claim back`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        val realStore = storeOn()
        val holding = (realStore.open(11, "sbx-1", Role.WORKER, "key-other-holder", "other-holder", "alpha") as ClaimOutcome.Done).claim
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)

        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-sandbox-held",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = first.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.message).isEqualTo("Another holder holds the open claim of sandbox `sbx-1`")

        val whileHeld = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-sandbox-held",
        )
        assertThat(whileHeld.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(whileHeld.body).isEqualTo(first.body)
        assertThat(realStore.list(ClaimFilter(open = true)).map { it.key }).containsExactly(holding.key)

        realStore.end(holding.key, EndReason.GIVEN_BACK)
        val afterGiveBack = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-sandbox-held",
        )

        assertThat(afterGiveBack.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(afterGiveBack.body).isEqualTo(first.body)
        assertThat(realStore.list(ClaimFilter(open = true))).isEmpty()
        assertThat(realStore.byRequest("key-sandbox-held")).isNull()
    }

    @Test
    fun `checks the bearer gate before it answers no-durable-store`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        given(storeProvider.getIfUnique()).willReturn(null)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-forbidden-before-store",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }

    @Test
    fun `returns 409 with not-your-turn and the next product when choose picks another product`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        weights.append(WeightEntry("beta", 1, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        wire()

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"beta","sandbox":"sbx-1"}""",
            "key-not-your-turn",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as NotYourTurnBody
        assertThat(error.code).isEqualTo("not-your-turn")
        assertThat(error.nextProduct).isEqualTo("alpha")
        assertThat(error.waitFor).isEqualTo("slot-free")
    }

    @Test
    fun `returns the same open claim to a repeat from the same sandbox after a rerank`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11, 12))
        wire()
        val claim = claim(key = "c-1", leaf = 11)
        openAnswers(claim)
        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-repeat-first",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        queueOrder.hold("alpha", listOf(12, 11))
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(claim))
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(claim))

        val repeat = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-repeat-second",
        )

        assertThat(repeat.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(repeat.body).isEqualTo(claim)
    }

    @Test
    fun `takes the new top leaf for the next sandbox after a rerank`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11, 12))
        wire()
        val firstClaim = claim(key = "c-1", leaf = 11)
        val secondClaim = claim(key = "c-2", leaf = 12, sandbox = "sbx-2")
        openAnswers(firstClaim, secondClaim)
        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-rerank-first",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        queueOrder.hold("alpha", listOf(12, 11))
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(firstClaim))

        val next = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-2"}""",
            "key-rerank-second",
        )

        assertThat(next.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(next.body).isEqualTo(secondClaim)
    }

    @Test
    fun `takes the next leaf for a second sandbox without a rerank when the top leaf already holds an open claim`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11, 12))
        wire()
        val firstClaim = claim(key = "c-1", leaf = 11)
        val secondClaim = claim(key = "c-2", leaf = 12, sandbox = "sbx-2")
        openAnswers(firstClaim, secondClaim)
        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-next-leaf-first",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(firstClaim))

        val next = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-2"}""",
            "key-next-leaf-second",
        )

        assertThat(next.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(next.body).isEqualTo(secondClaim)
    }

    @Test
    fun `answers 409 not-your-turn with nextProduct null when every eligible leaf already holds an open claim`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        wire()
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(claim(key = "c-1", leaf = 11)))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-2"}""",
            "key-no-free-slot",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as NotYourTurnBody
        assertThat(error.code).isEqualTo("not-your-turn")
        assertThat(error.nextProduct).isNull()
        assertThat(error.message)
            .contains("has no weight above zero")
            .contains("has no eligible unclaimed leaf")
        assertThat(error.next)
            .contains("PUT /weights/{product}")
            .contains("make a leaf of the product eligible")
            .contains("slot-free")
            .contains("POST /next-claim again")
    }

    @Test
    fun `answers 503 with the refusal cause when the open claim count cannot read a claimed leaf`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        wire()
        given(openClaims.openClaimsByProduct()).willReturn(
            GitHubResult.Refused("github-unavailable", "GitHub did not answer."),
        )

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-open-count-refused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("github-unavailable")
        assertThat(error.message).isEqualTo("GitHub did not answer.")
        assertThat(error.next)
            .isEqualTo("Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later.")
    }

    @Test
    fun `answers 503 with the code not-enabled and names lanes-claims while the lanes-claims flag is off`() {
        val offClaimsController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                port,
                gate,
                flags = { flagName -> flagName == "lanes-weights" },
            )

        val response = offClaimsController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-claims-flag-off",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("not-enabled")
        assertThat(error.message).contains("lanes-claims")
        verifyNoInteractions(storeProvider, openClaims, gate)
    }

    @Test
    fun `refuses a token without the make-claim scope and writes no claim`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        given(storeProvider.getIfUnique()).willReturn(store)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-no-scope",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(store, openClaims)
    }

    @Test
    fun `gives the next text of issue-not-found when GitHub cannot read a leaf`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        queueOrder.hold("alpha", listOf(99))
        wire()

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-issue-not-found",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.next)
            .isEqualTo(
                "Leaf 99 has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again.",
            )
    }

    @Test
    fun `gives the next text of github-unavailable when GitHub is unavailable`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        queueOrder.hold("alpha", listOf(11))
        val refusingPort = mock(GitHubPort::class.java)
        given(refusingPort.issue(11)).willReturn(GitHubResult.Refused("github-unavailable", "GitHub is down."))
        wire()
        val refusingController =
            NextClaimController(storeProvider, weights, openClaims, queueOrder, lastGrantTimes, refusingPort, gate, flagOn)

        val response = refusingController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-github-unavailable",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("github-unavailable")
        assertThat(error.next)
            .isEqualTo("Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later.")
    }

    @Test
    fun `returns 404 and writes nothing while the lanes-weights flag is off`() {
        val offStoreProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
        val offWeights = mock(WeightStore::class.java)
        val offOpenClaims = mock(OpenClaimCounter::class.java)
        val offPort = mock(GitHubPort::class.java)
        val offGate = mock(BearerGate::class.java)
        val offController =
            NextClaimController(
                offStoreProvider,
                offWeights,
                offOpenClaims,
                queueOrder,
                lastGrantTimes,
                offPort,
                offGate,
                flags = { false },
            )

        val response = offController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-weights-flag-off",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(offStoreProvider, offWeights, offOpenClaims, offPort, offGate)
    }

    @Test
    fun `answers 400 with bad-request when the body is only spaces and stores no claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))

        val response = controller.makeNextClaim("Bearer t", "   ", "key-body-spaces")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).isEqualTo("Body is not a JSON object")
        verifyNoInteractions(store, openClaims)
    }

    @Test
    fun `answers 400 when the Idempotency-Key header is missing`() {
        wire()

        val response = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-1"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).isEqualTo("Idempotency-Key header is missing")
        assertThat(error.next).isEqualTo("Send the Idempotency-Key header with a unique value for each new claim.")
    }

    @Test
    fun `answers 400 when the Idempotency-Key is blank`() {
        wire()

        val response = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-1"}""", "  ")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).isEqualTo("Idempotency-Key is blank or longer than 64 characters")
        assertThat(error.next).isEqualTo("Send a non-empty Idempotency-Key with at most 64 characters.")
    }

    @Test
    fun `answers 400 when the Idempotency-Key is longer than 64 characters`() {
        wire()

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "k".repeat(65),
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).isEqualTo("Idempotency-Key is blank or longer than 64 characters")
        assertThat(error.next).isEqualTo("Send a non-empty Idempotency-Key with at most 64 characters.")
    }

    @Test
    fun `answers 200 with the stored claim when the stored result of its Idempotency-Key is a claim`() {
        wire()
        val claim = claim(key = "c-1", leaf = 11)
        given(store.storedOutcomeByRequest("key-replay", "alpha", "sbx-1", "test-user"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-replay",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `answers 409 with the next-claim leaf-already-claimed next when the stored result of its Idempotency-Key is a refusal`() {
        wire()
        given(store.storedOutcomeByRequest("key-refused", "alpha", "sbx-1", "test-user"))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-refused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.message).isEqualTo("Another claim holds this leaf")
        assertThat(error.next).isEqualTo("Call POST /next-claim again with a new Idempotency-Key, which skips claimed leaves.")
    }

    @Test
    fun `answers 409 with request-id-reused when the stored result of its Idempotency-Key belongs to another sandbox`() {
        wire()
        given(store.storedOutcomeByRequest("key-reused", "alpha", "sbx-1", "test-user"))
            .willThrow(ClaimRequestIdReused("stored for another sandbox"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-reused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(error.message).isEqualTo("This Idempotency-Key was already used for a different request or by another holder")
        assertThat(error.next).isEqualTo("Send a new Idempotency-Key for a different product or sandbox.")
    }

    @Test
    fun `answers 200 with the stored claim when a retry races the first call and openClaim reports request-id-reused`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11, 12))
        wire()
        val stored = claim(key = "key-retry-race", leaf = 11)
        given(store.storedOutcomeByRequest("key-retry-race", "alpha", "sbx-1", "test-user"))
            .willReturn(null)
            .willReturn(ClaimOutcome.Done(stored))
        given(store.open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any()))
            .willThrow(ClaimRequestIdReused("stored for another leaf"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-retry-race",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(stored)
    }

    @Test
    fun `answers 409 with request-id-reused when openClaim finds the Idempotency-Key used for another request`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        wire()
        given(store.open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any()))
            .willThrow(ClaimRequestIdReused("stored for another leaf"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-open-reused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(error.message).isEqualTo("This Idempotency-Key was already used for a different request or by another holder")
        assertThat(error.next).isEqualTo("Send a new Idempotency-Key for a different product or sandbox.")
    }

    @Test
    fun `answers 409 with the next-claim leaf-already-claimed next when openClaim refuses the leaf`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        wire()
        given(store.open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any()))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-open-refused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.message).isEqualTo("Another claim holds this leaf")
        assertThat(error.next).isEqualTo("Call POST /next-claim again with a new Idempotency-Key, which skips claimed leaves.")
    }

    @Test
    fun `opens one leaf when two next-claim calls for the same sandbox run at the same time`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11, 12))
        wire()
        val realStore = storeOn()
        given(storeProvider.getIfUnique()).willReturn(realStore)
        val enteredCheck = CountDownLatch(1)
        val releaseFirst = CountDownLatch(1)
        val firstCall = AtomicInteger(1)
        val holdingPort = object : GitHubPort by port {
            override fun issue(leaf: Int): GitHubResult<IssueView> {
                if (firstCall.getAndSet(0) == 1) {
                    enteredCheck.countDown()
                    releaseFirst.await(5, TimeUnit.SECONDS)
                }
                return port.issue(leaf)
            }
        }
        val lockedController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                holdingPort,
                gate,
                flagOn,
            )
        val responses = CopyOnWriteArrayList<ResponseEntity<*>>()
        val first = Thread {
            responses.add(
                lockedController.makeNextClaim(
                    "Bearer t",
                    """{"product":"alpha","sandbox":"sbx-1"}""",
                    "key-same-sandbox-a",
                ),
            )
        }
        val second = Thread {
            responses.add(
                lockedController.makeNextClaim(
                    "Bearer t",
                    """{"product":"alpha","sandbox":"sbx-1"}""",
                    "key-same-sandbox-b",
                ),
            )
        }
        try {
            first.start()
            assertThat(enteredCheck.await(5, TimeUnit.SECONDS)).isTrue()
            second.start()
            Thread.sleep(200)
        } finally {
            releaseFirst.countDown()
            first.join(5000)
            second.join(5000)
        }
        assertThat(first.isAlive).isFalse()
        assertThat(second.isAlive).isFalse()
        val open = realStore.list(ClaimFilter(open = true))
        assertThat(open).hasSize(1)
        assertThat(responses).hasSize(2)
        assertThat(responses.map { (it.body as Claim).leaf }).containsOnly(open.single().leaf)
        assertThat(responses.map { it.statusCode })
            .containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.OK)
    }

    @Test
    fun `gives beta the next turn after alpha opens its claim when two products call at the same time`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        weights.append(WeightEntry("beta", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(12, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        port.hold(21, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-beta"))
        queueOrder.hold("alpha", listOf(11, 12))
        queueOrder.hold("beta", listOf(21))
        wire()
        val realStore = storeOn()
        given(storeProvider.getIfUnique()).willReturn(realStore)
        val enteredCheck = CountDownLatch(1)
        val releaseFirst = CountDownLatch(1)
        val firstCall = AtomicInteger(1)
        val holdingPort = object : GitHubPort by port {
            override fun issue(leaf: Int): GitHubResult<IssueView> {
                if (firstCall.getAndSet(0) == 1) {
                    enteredCheck.countDown()
                    releaseFirst.await(5, TimeUnit.SECONDS)
                }
                return port.issue(leaf)
            }
        }
        val realOpenClaims = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn)
        val turnLocks = ClaimLocks()
        val lockedController =
            NextClaimController(
                storeProvider,
                weights,
                realOpenClaims,
                queueOrder,
                lastGrantTimes,
                holdingPort,
                gate,
                flagOn,
                locks = turnLocks,
            )
        val alphaResponses = CopyOnWriteArrayList<ResponseEntity<*>>()
        val betaResponses = CopyOnWriteArrayList<ResponseEntity<*>>()
        val alpha = Thread {
            alphaResponses.add(
                lockedController.makeNextClaim(
                    "Bearer t",
                    """{"product":"alpha","sandbox":"sbx-a"}""",
                    "key-turn-alpha",
                ),
            )
        }
        val beta = Thread {
            betaResponses.add(
                lockedController.makeNextClaim(
                    "Bearer t",
                    """{"product":"beta","sandbox":"sbx-b"}""",
                    "key-turn-beta",
                ),
            )
        }
        try {
            alpha.start()
            assertThat(enteredCheck.await(5, TimeUnit.SECONDS)).isTrue()
            beta.start()
            val lockDeadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
            while (!turnLocks.turnLock.hasQueuedThreads() && System.nanoTime() < lockDeadline) {
                Thread.sleep(10)
            }
            assertThat(turnLocks.turnLock.hasQueuedThreads()).isTrue()
        } finally {
            releaseFirst.countDown()
            alpha.join(5000)
            beta.join(5000)
        }
        assertThat(alpha.isAlive).isFalse()
        assertThat(beta.isAlive).isFalse()
        assertThat(alphaResponses).hasSize(1)
        assertThat(betaResponses).hasSize(1)
        val alphaResponse = alphaResponses.single()
        val betaResponse = betaResponses.single()
        assertThat(alphaResponse.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(betaResponse.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat((alphaResponse.body as Claim).leaf).isEqualTo(11)
        assertThat((betaResponse.body as Claim).leaf).isEqualTo(21)
        val open = realStore.list(ClaimFilter(open = true))
        assertThat(open).hasSize(2)
        assertThat(open.all { it.role == Role.WORKER }).isTrue()
        assertThat(open.map { it.leaf }).containsExactlyInAnyOrder(11, 21)
    }

    @Test
    fun `returns 200 with the open claim of the sandbox for beta when the leaf lost the label product-alpha`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        weights.append(WeightEntry("beta", 1, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent"))
        queueOrder.hold("beta", listOf(11))
        val realStore = storeOn()
        realStore.open(11, "sbx-1", Role.WORKER, "key-open-alpha", "test-user", "alpha")
        val existing = realStore.byRequest("key-open-alpha")
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"beta","sandbox":"sbx-1"}""",
            "key-open-claim-beta",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(existing)
    }

    @Test
    fun `answers 200 with the ended claim when its key repeats after the claim ended and leaf 9515 lost product-lanes`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        port.hold(9515, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-lanes"))
        queueOrder.hold("lanes", listOf(9515))
        val realStore = storeOn()
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)

        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-ended-leaf-label-lost",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        val firstClaim = first.body as Claim
        assertThat(firstClaim.leaf).isEqualTo(9515)

        realStore.end(firstClaim.key, EndReason.GIVEN_BACK)
        port.hold(9515, state = IssueState.OPEN, labels = listOf("ready-for-agent"))
        queueOrder.hold("lanes", emptyList())

        val repeat = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-ended-leaf-label-lost",
        )

        assertThat(repeat.statusCode).isEqualTo(HttpStatus.OK)
        val replay = repeat.body as Claim
        assertThat(replay.key).isEqualTo(firstClaim.key)
        assertThat(replay.leaf).isEqualTo(9515)
        assertThat(replay.endedAt).isNotNull()
        assertThat(realStore.list()).hasSize(1)
        assertThat(realStore.list(ClaimFilter(open = true))).isEmpty()
        verify(openClaims).openClaimsByProduct()
    }

    @Test
    fun `skips a queue-order leaf without the product label and answers not-your-turn when no labelled leaf is left`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        port.hold(9515, state = IssueState.OPEN, labels = listOf("ready-for-agent"))
        port.hold(9516, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-lanes"))
        port.hold(9517, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-lanes"))
        queueOrder.hold("lanes", listOf(9515, 9516, 9517))
        val realStore = storeOn()
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)

        val first = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-skip-label-missing",
        )
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat((first.body as Claim).leaf).isEqualTo(9516)

        val next = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-2"}""",
            "key-skip-label-missing-next",
        )
        assertThat(next.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat((next.body as Claim).leaf).isEqualTo(9517)

        val last = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-3"}""",
            "key-skip-label-missing-last",
        )
        assertThat(last.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = last.body as NotYourTurnBody
        assertThat(error.code).isEqualTo("not-your-turn")
        assertThat(error.nextProduct).isNull()
        assertThat(error.message).contains("product-lanes")
        assertThat(error.next).contains("set the label `product-lanes` on the queued leaf")
        assertThat(realStore.list(ClaimFilter(open = true)).map { it.leaf }).containsExactlyInAnyOrder(9516, 9517)
    }

    @Test
    fun `answers 409 request-id-reused instead of not-your-turn when its Idempotency-Key belongs to another claim and the product has no eligible leaf`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        wire()
        given(store.storedOutcomeByRequest("key-reused-no-leaf", "lanes", "sbx-1", "test-user"))
            .willReturn(null)
        given(store.byRequest("key-reused-no-leaf"))
            .willReturn(claim(key = "c-other", leaf = 12, sandbox = "sbx-1"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-reused-no-leaf",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(error.message).isEqualTo("This Idempotency-Key was already used for a different request or by another holder")
        assertThat(error.next).isEqualTo("Send a new Idempotency-Key for a different product or sandbox.")
    }

    @Test
    fun `answers 409 request-id-reused from the early key check before any leaf selection`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        wire()
        given(store.storedOutcomeByRequest("key-label-reused", "lanes", "sbx-1", "test-user"))
            .willReturn(null)
        given(store.byRequest("key-label-reused"))
            .willReturn(claim(key = "c-other", leaf = 12, sandbox = "sbx-1"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-label-reused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(error.message).isEqualTo("This Idempotency-Key was already used for a different request or by another holder")
        assertThat(error.next).isEqualTo("Send a new Idempotency-Key for a different product or sandbox.")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
    }

    @Test
    fun `answers 200 with the stored claim when a concurrent copy stored its claim after the first stored lookup`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        queueOrder.hold("alpha", listOf(11))
        wire()
        val stored = claim(key = "key-concurrent-reuse", leaf = 11)
        given(store.storedOutcomeByRequest("key-concurrent-reuse", "alpha", "sbx-1", "test-user"))
            .willReturn(null)
            .willReturn(ClaimOutcome.Done(stored))
        given(store.byRequest("key-concurrent-reuse"))
            .willReturn(claim(key = "key-concurrent-reuse", leaf = 12, sandbox = "sbx-1"))

        val response = controller.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-concurrent-reuse",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(stored)
    }

    @Test
    fun `answers 409 leaf-product-changed when leaf 9515 changes its product label after the selection`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        queueOrder.hold("lanes", listOf(9515))
        val changingPort = mock(GitHubPort::class.java)
        val labelled = IssueView(
            number = 9515,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent", "product-lanes"),
            assignees = emptyList(),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        val unlabelled = labelled.copy(labels = listOf("ready-for-agent"))
        given(changingPort.issue(9515))
            .willReturn(GitHubResult.Done(labelled))
            .willReturn(GitHubResult.Done(labelled))
            .willReturn(GitHubResult.Done(unlabelled))
        given(changingPort.openPullRequests()).willReturn(GitHubResult.Done(emptyList<PullRequestView>()))
        wire()
        val changingController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                changingPort,
                gate,
                flagOn,
            )

        val response = changingController.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-leaf-label-changed",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-product-changed")
        assertThat(error.message).isEqualTo("Leaf 9515 no longer has the label product-lanes")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
    }

    @Test
    fun `answers 503 with the refusal code and stores no claim when the second read of the leaf refuses`() {
        weights.append(WeightEntry("lanes", 3, "test"))
        queueOrder.hold("lanes", listOf(9515))
        val refusingPort = mock(GitHubPort::class.java)
        val labelled = IssueView(
            number = 9515,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent", "product-lanes"),
            assignees = emptyList(),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        given(refusingPort.issue(9515))
            .willReturn(GitHubResult.Done(labelled))
            .willReturn(GitHubResult.Refused("github-unavailable", "GitHub is down."))
        given(refusingPort.openPullRequests()).willReturn(GitHubResult.Done(emptyList<PullRequestView>()))
        wire()
        val refusingController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                refusingPort,
                gate,
                flagOn,
            )

        val response = refusingController.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-second-read-refused",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("github-unavailable")
        assertThat(error.next)
            .isEqualTo("Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later.")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
    }

    @Test
    fun `answers the next claim with the leaf labelled product-Alpha for the product alpha`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-Alpha", "product-alpha"))
        wire()
        given(store.list(ClaimFilter(open = true)))
            .willReturn(emptyList())
            .willReturn(listOf(claim(key = "c-claimed-alpha", leaf = 11)))
        val expected = claim(key = "c-alpha-upper", leaf = 11)
        openAnswers(expected)
        val realOpenClaims = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn)
        val labelledController =
            NextClaimController(
                storeProvider,
                weights,
                realOpenClaims,
                queueOrder,
                lastGrantTimes,
                slugCheckedPort(),
                gate,
                flagOn,
            )

        val response = labelledController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-alpha-upper",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(expected)
    }

    @Test
    fun `answers the next claim for a good product when a leaf has the label product-foo_bar`() {
        weights.append(WeightEntry("alpha", 3, "test"))
        port.hold(20, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-foo_bar"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-alpha"))
        val realStore = storeOn()
        realStore.open(20, "sbx-other", Role.WORKER, "key-other", "other-user", "foo_bar")
        wire()
        given(storeProvider.getIfUnique()).willReturn(realStore)
        val realOpenClaims = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn)
        val goodProductController =
            NextClaimController(
                storeProvider,
                weights,
                realOpenClaims,
                queueOrder,
                lastGrantTimes,
                slugCheckedPort(),
                gate,
                flagOn,
            )

        val response = goodProductController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-foo-bar",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isInstanceOf(Claim::class.java)
        assertThat((response.body as Claim).leaf).isEqualTo(11)
    }

    @Test
    fun `answers the leaf of lanes when the weights hold Alpha beside lanes`() {
        weights.append(WeightEntry("Alpha", 3, "test"))
        weights.append(WeightEntry("lanes", 3, "test"))
        port.hold(11, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-Alpha"))
        port.hold(21, state = IssueState.OPEN, labels = listOf("ready-for-agent", "product-lanes"))
        wire()
        val expected = claim(key = "c-lanes", leaf = 21)
        openAnswers(expected)
        val labelledController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                slugCheckedPort(),
                gate,
                flagOn,
            )

        val response = labelledController.makeNextClaim(
            "Bearer t",
            """{"product":"lanes","sandbox":"sbx-1"}""",
            "key-alpha-beside-lanes",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat((response.body as Claim).leaf).isEqualTo(21)
    }

    @Test
    fun `answers the normal no-eligible-leaf answer, not a refusal, when the only stored product is Alpha`() {
        weights.append(WeightEntry("Alpha", 3, "test"))
        wire()
        val labelledController =
            NextClaimController(
                storeProvider,
                weights,
                openClaims,
                queueOrder,
                lastGrantTimes,
                slugCheckedPort(),
                gate,
                flagOn,
            )

        val response = labelledController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
            "key-only-alpha-weight",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(response.statusCode).isNotEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as NotYourTurnBody
        assertThat(error.code).isEqualTo("not-your-turn")
        assertThat(error.nextProduct).isNull()
    }

    private fun slugCheckedPort(): GitHubPort {
        val slug = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")
        return object : GitHubPort by port {
            override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> =
                if (slug.matches(productSlug)) {
                    port.openLeaves(productSlug)
                } else {
                    GitHubResult.Refused("bad-request", "The product is not a slug. Send a lower-case slug such as `lanes`.")
                }
        }
    }

    private fun openAnswers(vararg claims: Claim) {
        doAnswer { invocation ->
            val leaf = invocation.getArgument<Int>(0)
            val sandbox = invocation.getArgument<String>(1)
            val role = invocation.getArgument<Role>(2)
            val claim = claims.firstOrNull { it.leaf == leaf && it.sandbox == sandbox && it.role == role }
            if (claim != null) ClaimOutcome.Done(claim)
            else ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED)
        }.`when`(store).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
    }

    private fun storeOn(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)

    private fun wire() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))
        given(store.list(ClaimFilter(open = true))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 10))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 12))).willReturn(emptyList())
        doReturn(null).`when`(store).byRequest(anyString())
        given(openClaims.openClaimsByProduct()).willReturn(GitHubResult.Done(emptyMap()))
    }

    private fun claim(key: String, leaf: Int, sandbox: String = "sbx-1") =
        Claim(
            key = key,
            leaf = leaf,
            sandbox = sandbox,
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
            holder = "test-user",
        )
}
