package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions

class WeightBoardConcurrencyTest {
    @Test
    fun `writes one audit entry when two identical calls arrive at the same time`() {
        repeat(500) { round ->
            val store = statefulStore()
            val claims = mock(OpenClaimCounter::class.java)
            val audit = mock(AuditLog::class.java)
            val board = WeightBoard(store, claims, audit)
            val start = CountDownLatch(1)
            val callers = List(2) { Thread { start.await(); board.setWeight("alpha", 3, "owner sets alpha $round") } }
            callers.forEach { it.start() }
            start.countDown()
            callers.forEach { it.join() }

            verify(audit, times(1)).audit("set-weight", "weight/alpha", "0", "3", "owner sets alpha $round")
            verifyNoMoreInteractions(audit)
        }
    }

    private fun statefulStore(): WeightStore {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val store = mock(WeightStore::class.java)
        given(store.entries()).willAnswer { entries.toList() }
        given(store.currentWeights()).willAnswer { entries.associate { it.product to it.weight } }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        return store
    }
}
