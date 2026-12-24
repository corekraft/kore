package dev.kore.lanes.weights

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock

class WeightBoardConcurrencyTest {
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
            val board = WeightBoard(store, mock(OpenClaimCounter::class.java))
            val start = CountDownLatch(1)
            val outcomes = CopyOnWriteArrayList<SetWeightOutcome>()
            val callers = listOf("key-a" to 3L, "key-b" to 5L).map { (key, weight) ->
                Thread {
                    start.await()
                    outcomes.add(board.setWeight(key, "alpha", weight, "owner sets alpha", 0))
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
    fun `an unkeyed write waits for a keyed call that is checking its version, so no change lands between the check and the append`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val insideVersionCheck = CountDownLatch(1)
        val release = CountDownLatch(1)
        val unkeyedAppended = CountDownLatch(1)
        val store = mock(WeightStore::class.java)
        given(store.entries()).willAnswer {
            val snapshot = entries.toList()
            insideVersionCheck.countDown()
            release.await(5, java.util.concurrent.TimeUnit.SECONDS)
            snapshot
        }
        doAnswer {
            val entry = it.getArgument<WeightEntry>(0)
            entries.add(entry)
            if (entry.key == null) unkeyedAppended.countDown()
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        val board = WeightBoard(store, mock(OpenClaimCounter::class.java))
        val keyed = Thread { board.setWeight("key-a", "alpha", 3, "x", 0) }
        val unkeyed = Thread { board.setWeight("alpha", 5, "y") }
        try {
            keyed.start()
            assertThat(insideVersionCheck.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue()
            unkeyed.start()
            assertThat(unkeyedAppended.await(200, java.util.concurrent.TimeUnit.MILLISECONDS))
                .describedAs("the unkeyed write must wait until the keyed call has appended")
                .isFalse()
        } finally {
            release.countDown()
            keyed.join()
            unkeyed.join()
        }

        assertThat(entries).containsExactly(
            WeightEntry("alpha", 3, "x", key = "key-a", version = 0),
            WeightEntry("alpha", 5, "y"),
        )
    }
}
