package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.queues.FakeQueueOrder
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.weights.FakeLastGrantTimes
import dev.kore.lanes.weights.InMemoryWeightStore
import dev.kore.lanes.weights.OpenClaimCounter
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyInt
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class NextClaimControllerTest {
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val store = mock(ClaimStore::class.java)
    private val weights = InMemoryWeightStore()
    private val openClaims = mock(OpenClaimCounter::class.java)
    private val queueOrder = FakeQueueOrder()
    private val lastGrantTimes = FakeLastGrantTimes()
    private val port = FakeGitHubPort()
    private val gate = mock(BearerGate::class.java)
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-weights" }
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
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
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
        val first = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-1"}""")
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        queueOrder.hold("alpha", listOf(12, 11))
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(claim))

        val repeat = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-1"}""")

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
        val first = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-1"}""")
        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        queueOrder.hold("alpha", listOf(12, 11))
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(firstClaim))

        val next = controller.makeNextClaim("Bearer t", """{"product":"alpha","sandbox":"sbx-2"}""")

        assertThat(next.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(next.body).isEqualTo(secondClaim)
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
            ) { false }

        val response = offController.makeNextClaim(
            "Bearer t",
            """{"product":"alpha","sandbox":"sbx-1"}""",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(offStoreProvider, offWeights, offOpenClaims, offPort, offGate)
    }

    private fun openAnswers(vararg claims: Claim) {
        doAnswer { invocation ->
            val leaf = invocation.getArgument<Int>(0)
            val sandbox = invocation.getArgument<String>(1)
            val role = invocation.getArgument<Role>(2)
            val claim = claims.firstOrNull { it.leaf == leaf && it.sandbox == sandbox && it.role == role }
            if (claim != null) ClaimOutcome.Done(claim)
            else ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED)
        }.`when`(store).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString())
    }

    private fun wire() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))
        given(store.list(ClaimFilter(open = true))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 10))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 12))).willReturn(emptyList())
        doReturn(null).`when`(store).byRequest(anyString())
        given(openClaims.openClaimsByProduct()).willReturn(emptyMap())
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
        )
}
