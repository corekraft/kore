package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.InMemoryAuditStore
import dev.kore.lanes.claims.Claim
import dev.kore.lanes.claims.ClaimFilter
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.claims.ClaimStoreOpenClaimCounter
import dev.kore.lanes.claims.Role
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.github.OpenLeaf
import java.sql.SQLException
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.dao.DuplicateKeyException

class WeightBoardTest {
    private val store = mock(WeightStore::class.java)
    private val claims = mock(OpenClaimCounter::class.java)
    private val audit = mock(AuditLog::class.java)
    private val port = mock(GitHubPort::class.java)
    private val board = WeightBoard(store, claims, audit, port)

    @BeforeEach
    fun storeNoWeightsAndNoClaims() {
        given(store.entries()).willReturn(emptyList())
        given(store.currentWeights()).willReturn(emptyMap())
        given(store.entries()).willReturn(emptyList())
        given(claims.openClaimsByProduct()).willReturn(GitHubResult.Done(emptyMap()))
        given(port.openLeaves(anyString())).willReturn(GitHubResult.Done(emptyList()))
        given(port.openPullRequests()).willReturn(GitHubResult.Done(emptyList()))
    }

    @Test
    fun `stores the weight of a product that never had one at version 0, on one entry with its key and version`() {
        val outcome = board.setWeight("key-1", "alpha", 3, "a reason", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "a reason", key = "key-1", version = 0, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `stores a change of weight from the version that is current, on one entry with its key and that version`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "first")))

        val outcome = board.setWeight("key-2", "alpha", 5, "second", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 5, "second", key = "key-2", version = 1, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `keeps the key of a repeat of the latest weight and reason on an entry marked as no change, and no new version`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x")))

        val outcome = board.setWeight("key-3", "alpha", 3, "x", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Unchanged)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "x", key = "key-3", version = 1, changed = false, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `compares with the latest entry of the weight store, so a change back to an older weight is stored`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-4", "alpha", 3, "x", 2, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "x", key = "key-4", version = 2, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `keeps the weight unwritten when the write fails, so a retry with the same key stores it`() {
        doThrow(IllegalStateException("the weight store is down"))
            .doNothing()
            .`when`(store).append(anyEntry())

        assertThatThrownBy { board.setWeight("key-5", "alpha", 3, "x", 0, "caller") }
            .isInstanceOf(IllegalStateException::class.java)

        val retry = board.setWeight("key-5", "alpha", 3, "x", 0, "caller")

        assertThat(retry).isEqualTo(SetWeightOutcome.Written)
        verify(store, times(2)).append(WeightEntry("alpha", 3, "x", key = "key-5", version = 0, caller = "caller"))
    }

    @Test
    fun `writes once when a unique violation names another constraint, with no retry`() {
        val violation =
            DuplicateKeyException(
                "duplicate key value violates unique constraint \"another_constraint\"",
                SQLException("duplicate key value violates unique constraint \"another_constraint\""),
            )
        doThrow(violation).`when`(store).append(anyEntry())

        assertThatThrownBy { board.setWeight("key-15", "alpha", 3, "x", 0, "caller") }
            .isSameAs(violation)
        verify(store, times(1)).entries()
        verify(store, times(1)).append(anyEntry())
    }

    @Test
    fun `answers a retry that comes after the weight was stored before the stop as repeated, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-10", version = 0, caller = "caller")))

        val retry = board.setWeight("key-10", "alpha", 3, "x", 0, "caller")

        assertThat(retry).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `answers a second send of a stored key as repeated, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-6", version = 0, caller = "caller")))

        val outcome = board.setWeight("key-6", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `answers a late repeat of a stored key as repeated while a newer weight stands, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(WeightEntry("alpha", 3, "x", key = "key-7", version = 0, caller = "caller"), WeightEntry("alpha", 5, "y")),
        )

        val outcome = board.setWeight("key-7", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `answers a late retry of a repeat that kept its key as repeated while a newer weight stands, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(
                WeightEntry("alpha", 3, "x"),
                WeightEntry("alpha", 3, "x", key = "key-11", version = 1, changed = false, caller = "caller"),
                WeightEntry("alpha", 5, "y"),
            ),
        )

        val outcome = board.setWeight("key-11", "alpha", 3, "x", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `refuses a key that a repeat kept when it comes with other content, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(
                WeightEntry("alpha", 3, "x"),
                WeightEntry("alpha", 3, "x", key = "key-12", version = 1, changed = false, caller = "caller"),
            ),
        )

        val outcome = board.setWeight("key-12", "alpha", 5, "x", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.KeyReused)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `counts only the changes toward the version, so a repeat does not move the version`() {
        given(store.entries()).willReturn(
            listOf(
                WeightEntry("alpha", 3, "x"),
                WeightEntry("alpha", 3, "x", key = "key-13", version = 1, changed = false, caller = "caller"),
            ),
        )

        val outcome = board.setWeight("key-14", "alpha", 5, "y", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 5, "y", key = "key-14", version = 1, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `refuses a stored key that comes with other content, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-8", version = 0, caller = "caller")))

        val outcome = board.setWeight("key-8", "alpha", 5, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.KeyReused)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `refuses a new key with a version that is not current, reports the current version, and keeps the newer weight`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-9", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.StaleVersion(current = 2))
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `writes one audit entry for a change of weight from 0 to 3, with the reason`() {
        board.setWeight("key-a1", "alpha", 3, "owner sets alpha", 0, "caller")

        verify(audit).audit(
            caller = "caller",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-a1",
        )
    }

    @Test
    fun `writes an audit entry with the weight before the change, taken from the latest stored change`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "first")))

        board.setWeight("key-a2", "alpha", 5, "second", 1, "caller")

        verify(audit).audit(
            caller = "caller",
            subject = "weight/alpha",
            before = "3",
            after = "5",
            reason = "second",
            key = "key-a2",
        )
    }

    @Test
    fun `keeps the weight unwritten when the audit write fails, and the same call again stores the weight and one entry`() {
        doThrow(IllegalStateException("the audit store is down"))
            .doNothing()
            .`when`(audit).audit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString())

        assertThatThrownBy { board.setWeight("key-a3", "alpha", 3, "owner sets alpha", 0, "caller") }
            .isInstanceOf(IllegalStateException::class.java)
        verify(store, never()).append(anyEntry())

        board.setWeight("key-a3", "alpha", 3, "owner sets alpha", 0, "caller")

        verify(store).append(WeightEntry("alpha", 3, "owner sets alpha", key = "key-a3", version = 0, caller = "caller"))
        verify(audit, times(2)).audit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString())
    }

    @Test
    fun `keeps one audit entry when the weight store throws once and the same call is retried with its key`() {
        val auditStore = InMemoryAuditStore()
        val boardWithAuditStore = WeightBoard(
            store,
            claims,
            AuditLog(auditStore, Clock.fixed(Instant.parse("2026-12-23T12:00:00Z"), ZoneOffset.UTC)),
            port,
        )
        doThrow(IllegalStateException("the weight store is down"))
            .doNothing()
            .`when`(store).append(anyEntry())

        assertThatThrownBy { boardWithAuditStore.setWeight("key-a4", "alpha", 3, "owner sets alpha", 0, "caller") }
            .isInstanceOf(IllegalStateException::class.java)

        val retry = boardWithAuditStore.setWeight("key-a4", "alpha", 3, "owner sets alpha", 0, "caller")

        assertThat(retry).isEqualTo(SetWeightOutcome.Written)
        assertThat(auditStore.entries().map { it.key to it.after }).containsExactly("key-a4" to "3")
    }

    @Test
    fun `writes no audit entry for a repeat of a stored key, since it changes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "owner sets alpha", key = "key-c1", version = 0, caller = "caller")))

        val outcome = board.setWeight("key-c1", "alpha", 3, "owner sets alpha", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verifyNoInteractions(audit)
    }

    @Test
    fun `writes no audit entry for a new key that repeats the latest weight and reason, since it changes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "owner sets alpha")))

        val outcome = board.setWeight("key-c2", "alpha", 3, "owner sets alpha", 1, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Unchanged)
        verifyNoInteractions(audit)
    }

    @Test
    fun `writes no audit entry for a stale version that is refused, so a late retry leaves the log as it was`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-c3", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.StaleVersion(current = 2))
        verifyNoInteractions(audit)
        verify(store, never()).append(anyEntry())
    }

    @Test
    fun `shows each product with its weight and its share of the weights of the products that have an eligible leaf`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))
        eligible("alpha", 1)
        eligible("beta", 2)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.0, version = 0),
        )
    }

    @Test
    fun `shows a share of one for alpha and zero for beta when only alpha has an eligible leaf`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))
        eligible("alpha", 1)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 1, share = 0.0, realShare = 0.0, version = 0),
        )
    }

    @Test
    fun `shows a share of zero for beta and keeps the share of alpha at one when the weight of beta is zero`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 0L))
        eligible("alpha", 1)
        eligible("beta", 2)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 0, share = 0.0, realShare = 0.0, version = 0),
        )
        verify(port, never()).openLeaves("beta")
    }

    @Test
    fun `shows a share of zero for every product while the total of the weights is zero`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 0L, "beta" to 0L))
        eligible("alpha", 1)
        eligible("beta", 2)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 0, share = 0.0, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 0, share = 0.0, realShare = 0.0, version = 0),
        )
        verifyNoInteractions(port)
    }

    @Test
    fun `reads the open pull requests once for the listing and stops per product at the first eligible leaf`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 1L, "beta" to 1L))
        given(port.openPullRequests()).willReturn(GitHubResult.Done(emptyList()))
        given(port.openLeaves("alpha")).willReturn(GitHubResult.Done(leavesFor("alpha", first = 1)))
        given(port.openLeaves("beta")).willReturn(GitHubResult.Done(leavesFor("beta", first = 101)))
        given(port.issue(2)).willReturn(readyIssue(2, "alpha"))
        given(port.issue(102)).willReturn(readyIssue(102, "beta"))

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 1, share = 0.5, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 1, share = 0.5, realShare = 0.0, version = 0),
        )
        verify(port, times(1)).openLeaves("alpha")
        verify(port, times(1)).openLeaves("beta")
        verify(port, times(1)).issue(2)
        verify(port, times(1)).issue(102)
        verify(port, times(1)).openPullRequests()
        verifyNoMoreInteractions(port)
    }

    @Test
    fun `shows each product with its real share of the open claims`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))
        given(claims.openClaimsByProduct()).willReturn(GitHubResult.Done(mapOf("alpha" to 1, "beta" to 3)))
        eligible("alpha", 1)
        eligible("beta", 2)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.25, version = 0),
            ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.75, version = 0),
        )
    }

    @Test
    fun `shows a real share of one for alpha with one open worker claim and one open lane-lead claim`() {
        val fakePort =
            FakeGitHubPort().apply {
                hold(11, labels = listOf("product-alpha"))
                hold(12, labels = listOf("product-alpha", "ready-for-agent"))
                hold(13, labels = listOf("product-beta", "ready-for-agent"))
                hold(14, labels = listOf("product-beta"))
            }
        val claim = { key: String, leaf: Int, role: Role ->
            Claim(
                key = key,
                leaf = leaf,
                sandbox = "sbx-1",
                role = role,
                startedAt = Instant.EPOCH,
                endedAt = null,
                endReason = null,
            )
        }
        val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
        val claimStore = mock(ClaimStore::class.java)
        given(storeProvider.getIfUnique()).willReturn(claimStore)
        given(claimStore.list(ClaimFilter(open = true))).willReturn(
            listOf(claim("c-1", 11, Role.WORKER), claim("c-2", 14, Role.LANE_LEAD)),
        )
        val flags: FlagSource = { flagName -> flagName == "lanes-claims" }
        val counter = ClaimStoreOpenClaimCounter(storeProvider, fakePort, flags)
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))
        val realBoard = WeightBoard(store, counter, audit, fakePort)

        assertThat((realBoard.listWeights() as ListWeightsOutcome.Done).weights).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 1.0, version = 0),
            ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.0, version = 0),
        )
    }

    @Test
    fun `shows a real share of zero for every product while the claim port counts no open claim`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        eligible("alpha", 1)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0, version = 0),
        )
    }

    @Test
    fun `lists a product that holds an open claim but has no weight, with weight zero`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        given(claims.openClaimsByProduct()).willReturn(GitHubResult.Done(mapOf("beta" to 2)))
        eligible("alpha", 1)

        assertThat(listed()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0, version = 0),
            ProductWeight(product = "beta", weight = 0, share = 0.0, realShare = 1.0, version = 0),
        )
    }

    @Test
    fun `shows the version of each product as the number of its stored changes`() {
        given(store.entries()).willReturn(
            listOf(WeightEntry("alpha", 3, "a"), WeightEntry("alpha", 5, "b"), WeightEntry("beta", 1, "c")),
        )
        given(store.currentWeights()).willReturn(mapOf("alpha" to 5L, "beta" to 1L))

        assertThat(listed().map { it.product to it.version })
            .containsExactly("alpha" to 2L, "beta" to 1L)
    }

    @Test
    fun `does not count a repeat kept as no change in the version, so a caller that reads it can send the next change`() {
        given(store.entries()).willReturn(
            listOf(
                WeightEntry("alpha", 3, "a"),
                WeightEntry("alpha", 3, "a", key = "key-9", version = 1, changed = false),
            ),
        )
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))

        assertThat(listed().single().version).isEqualTo(1L)
    }

    @Test
    fun `lists the products in the order of their slug`() {
        given(store.currentWeights()).willReturn(mapOf("beta" to 1L, "alpha" to 1L))

        assertThat(listed().map { it.product }).containsExactly("alpha", "beta")
    }

    @Test
    fun `refuses a key that a call for another product already used, since one key space covers the whole board`() {
        given(store.entries()).willReturn(listOf(WeightEntry("beta", 1, "x", key = "key-s", version = 0, caller = "caller")))

        val outcome = board.setWeight("key-s", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.KeyReused)
        verify(store, never()).append(anyEntry())
    }

    @Test
    fun `answers a repeat of a completed key as repeated when a new board reads the same store`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val sharedStore = mock(WeightStore::class.java)
        given(sharedStore.entries()).willAnswer { entries.toList() }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            null
        }.`when`(sharedStore).append(anyEntry())
        WeightBoard(sharedStore, claims, audit, port).setWeight("key-r", "alpha", 3, "x", 0, "caller")

        val secondBoard = WeightBoard(sharedStore, claims, audit, port)
        val outcome = secondBoard.setWeight("key-r", "alpha", 3, "x", 0, "caller")

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        assertThat(entries).containsExactly(WeightEntry("alpha", 3, "x", key = "key-r", version = 0, caller = "caller"))
    }

    @Test
    fun `writes one audit entry with the caller identity of the token that made the change`() {
        board.setWeight("key-id1", "alpha", 3, "owner sets alpha", 0, "user-123")

        verify(audit).audit(
            caller = "user-123",
            subject = "weight/alpha",
            before = "0",
            after = "3",
            reason = "owner sets alpha",
            key = "key-id1",
        )
    }

    @Test
    fun `passes a GitHub refusal from the open claim counter to the caller`() {
        val refused = GitHubResult.Refused("github-unavailable", "GitHub is down.")
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        given(claims.openClaimsByProduct()).willReturn(refused)

        assertThat(board.listWeights()).isEqualTo(ListWeightsOutcome.Refused(refused))
    }

    @Test
    fun `passes a GitHub refusal from the eligible leaf read to the caller`() {
        val refused = GitHubResult.Refused("github-unavailable", "GitHub is down.")
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        given(port.openLeaves("alpha")).willReturn(refused)

        assertThat(board.listWeights()).isEqualTo(ListWeightsOutcome.Refused(refused))
    }

    private fun leavesFor(product: String, first: Int): List<OpenLeaf> =
        (0 until 50).map { index ->
            OpenLeaf(
                number = first + index,
                labels =
                    if (index == 0) {
                        listOf("product-$product")
                    } else {
                        listOf("product-$product", "ready-for-agent")
                    },
            )
        }

    private fun readyIssue(number: Int, product: String): GitHubResult<IssueView> =
        GitHubResult.Done(
            IssueView(
                number = number,
                state = IssueState.OPEN,
                labels = listOf("product-$product", "ready-for-agent"),
                assignees = emptyList(),
                subIssueCount = 0,
                openBlockers = emptyList(),
            ),
        )

    private fun eligible(product: String, leaf: Int) {
        given(port.openLeaves(product))
            .willReturn(GitHubResult.Done(listOf(OpenLeaf(leaf, listOf("product-$product", "ready-for-agent")))))
        given(port.issue(leaf))
            .willReturn(
                GitHubResult.Done(
                    IssueView(
                        number = leaf,
                        state = IssueState.OPEN,
                        labels = listOf("product-$product", "ready-for-agent"),
                        assignees = emptyList(),
                        subIssueCount = 0,
                        openBlockers = emptyList(),
                    ),
                ),
            )
    }

    private fun listed(): List<ProductWeight> =
        (board.listWeights() as ListWeightsOutcome.Done).weights

    private fun anyEntry(): WeightEntry = any(WeightEntry::class.java) ?: WeightEntry("", 0, "")
}
