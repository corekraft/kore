package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.OpenLeaf
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions

class WeightBoardConcurrencyTest {
    @Test
    fun `writes one audit entry when two identical calls arrive at the same time`() {
        repeat(200) {
            val entries = CopyOnWriteArrayList<WeightEntry>()
            val store = statefulStore(entries)
            val audit = mock(AuditLog::class.java)
            val board = WeightBoard(store, mock(OpenClaimCounter::class.java), audit, mock(GitHubPort::class.java))
            val start = CountDownLatch(1)
            val outcomes = CopyOnWriteArrayList<SetWeightOutcome>()
            val callers = List(2) {
                Thread {
                    start.await()
                    outcomes.add(board.setWeight("key-same", "alpha", 3, "owner sets alpha", 0, "caller"))
                }
            }
            callers.forEach { it.start() }
            start.countDown()
            callers.forEach { it.join() }

            verify(audit, times(1)).audit("caller", "weight/alpha", "0", "3", "owner sets alpha", "key-same")
            verifyNoMoreInteractions(audit)
            assertThat(outcomes).containsExactlyInAnyOrder(SetWeightOutcome.Written, SetWeightOutcome.Repeated)
        }
    }

    @Test
    fun `stores one weight and answers the other call with a stale version when two calls with the same version run at the same time`() {
        repeat(200) {
            val entries = CopyOnWriteArrayList<WeightEntry>()
            val store = mock(WeightStore::class.java)
            given(store.entries()).willAnswer { entries.toList() }
            doAnswer {
                entries.add(it.getArgument<WeightEntry>(0))
                null
            }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
            val board = WeightBoard(store, mock(OpenClaimCounter::class.java), mock(AuditLog::class.java), mock(GitHubPort::class.java))
            val start = CountDownLatch(1)
            val outcomes = CopyOnWriteArrayList<SetWeightOutcome>()
            val callers = listOf("key-a" to 3L, "key-b" to 5L).map { (key, weight) ->
                Thread {
                    start.await()
                    outcomes.add(board.setWeight(key, "alpha", weight, "owner sets alpha", 0, "caller"))
                }
            }
            callers.forEach { it.start() }
            start.countDown()
            callers.forEach { it.join() }

            assertThat(entries).hasSize(1)
            assertThat(outcomes).containsExactlyInAnyOrder(SetWeightOutcome.Written, SetWeightOutcome.StaleVersion(current = 1))
        }
    }

    @Test
    fun `a second keyed write waits for a first keyed call that is checking its version, so it reads the version after the first append`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val insideVersionCheck = CountDownLatch(1)
        val release = CountDownLatch(1)
        val versionChecks = AtomicInteger()
        val store = mock(WeightStore::class.java)
        given(store.entries()).willAnswer {
            val snapshot = entries.toList()
            versionChecks.incrementAndGet()
            insideVersionCheck.countDown()
            release.await(5, java.util.concurrent.TimeUnit.SECONDS)
            snapshot
        }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        val board = WeightBoard(store, mock(OpenClaimCounter::class.java), mock(AuditLog::class.java), mock(GitHubPort::class.java))
        val outcomes = CopyOnWriteArrayList<SetWeightOutcome>()
        val first = Thread { outcomes.add(board.setWeight("key-a", "alpha", 3, "x", 0, "caller")) }
        val second = Thread { outcomes.add(board.setWeight("key-b", "alpha", 5, "y", 0, "caller")) }
        try {
            first.start()
            assertThat(insideVersionCheck.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue()
            second.start()
            Thread.sleep(200)
            assertThat(versionChecks.get())
                .describedAs("the second keyed write must wait until the first keyed call has appended")
                .isEqualTo(1)
        } finally {
            release.countDown()
            first.join()
            second.join()
        }

        assertThat(entries).containsExactly(WeightEntry("alpha", 3, "x", key = "key-a", version = 0, caller = "caller"))
        assertThat(outcomes).containsExactlyInAnyOrder(SetWeightOutcome.Written, SetWeightOutcome.StaleVersion(current = 1))
    }

    @Test
    fun `a write waits until a listing has read the weights and the versions, so a listing never mixes two states`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val insideWeightRead = CountDownLatch(1)
        val release = CountDownLatch(1)
        val appends = AtomicInteger()
        val store = mock(WeightStore::class.java)
        given(store.currentWeights()).willAnswer {
            insideWeightRead.countDown()
            release.await(5, java.util.concurrent.TimeUnit.SECONDS)
            emptyMap<String, Long>()
        }
        given(store.entries()).willAnswer { entries.toList() }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            appends.incrementAndGet()
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        val claims = mock(OpenClaimCounter::class.java)
        given(claims.openClaimsByProduct()).willReturn(GitHubResult.Done(emptyMap()))
        val port = mock(GitHubPort::class.java)
        given(port.openLeaves(anyString())).willReturn(GitHubResult.Done(emptyList()))
        val board = WeightBoard(store, claims, mock(AuditLog::class.java), port)
        val listing = Thread { board.listWeights() }
        val writer = Thread { board.setWeight("key-w", "alpha", 3, "x", 0, "caller") }
        try {
            listing.start()
            assertThat(insideWeightRead.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue()
            writer.start()
            Thread.sleep(200)
            assertThat(appends.get())
                .describedAs("the write must wait until the listing has read the weights and the versions")
                .isEqualTo(0)
        } finally {
            release.countDown()
            listing.join()
            writer.join()
        }

        assertThat(entries).containsExactly(WeightEntry("alpha", 3, "x", key = "key-w", version = 0, caller = "caller"))
    }

    @Test
    fun `a write goes through while the GitHub port hangs in openLeaves`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val store = statefulStore(entries)
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        val claims = mock(OpenClaimCounter::class.java)
        given(claims.openClaimsByProduct()).willReturn(GitHubResult.Done(emptyMap()))
        val insideOpenLeaves = CountDownLatch(1)
        val release = CountDownLatch(1)
        val port = mock(GitHubPort::class.java)
        given(port.openLeaves("alpha")).willAnswer {
            insideOpenLeaves.countDown()
            release.await(5, java.util.concurrent.TimeUnit.SECONDS)
            GitHubResult.Done(emptyList<OpenLeaf>())
        }
        val board = WeightBoard(store, claims, mock(AuditLog::class.java), port)
        val outcome = AtomicReference<SetWeightOutcome>()
        val listing = Thread { board.listWeights() }
        val writer = Thread { outcome.set(board.setWeight("key-w", "alpha", 3, "x", 0, "caller")) }
        try {
            listing.start()
            assertThat(insideOpenLeaves.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue()
            writer.start()
            writer.join(5000)
            assertThat(writer.isAlive)
                .describedAs("the write must not wait for the GitHub port")
                .isFalse()
            assertThat(outcome.get()).isEqualTo(SetWeightOutcome.Written)
        } finally {
            release.countDown()
            listing.join()
            writer.join()
        }

        assertThat(entries).containsExactly(WeightEntry("alpha", 3, "x", key = "key-w", version = 0, caller = "caller"))
    }

    private fun statefulStore(entries: CopyOnWriteArrayList<WeightEntry>): WeightStore {
        val store = mock(WeightStore::class.java)
        given(store.entries()).willAnswer { entries.toList() }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        return store
    }
}
