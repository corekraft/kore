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
}
