package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.github.GitHubPort
import java.util.concurrent.CopyOnWriteArrayList
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock

class WeightIdempotencyKeyOwnershipTest {
    @Test
    fun `keeps each weight key with its caller, so two callers use the same key and a repeat by the same caller is repeated`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val board = boardOver(entries)

        val first = board.setWeight("shared-key", "alpha", 3, "owner sets alpha", 0, "caller-a")
        val second = board.setWeight("shared-key", "beta", 1, "owner sets beta", 0, "caller-b")
        val repeat = board.setWeight("shared-key", "alpha", 3, "owner sets alpha", 0, "caller-a")

        assertThat(listOf(first, second, repeat)).containsExactly(
            SetWeightOutcome.Written,
            SetWeightOutcome.Written,
            SetWeightOutcome.Repeated,
        )
        assertThat(entries).hasSize(2)
    }

    @Test
    fun `gives no repeated answer for an entry with no caller to any caller`() {
        listOf("caller-a", "caller-b").forEach { caller ->
            val entries = CopyOnWriteArrayList<WeightEntry>()
            entries.add(WeightEntry("alpha", 3, "owner sets alpha", key = "shared-key", version = 0, changed = false))
            val board = boardOver(entries)

            val outcome = board.setWeight("shared-key", "alpha", 3, "owner sets alpha", 0, caller)

            assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
            assertThat(entries).containsExactly(
                WeightEntry("alpha", 3, "owner sets alpha", key = "shared-key", version = 0, changed = false),
                WeightEntry("alpha", 3, "owner sets alpha", key = "shared-key", version = 0, caller = caller),
            )
        }
    }

    @Test
    fun `refuses a key that the same caller sends with another weight, as key reused`() {
        val entries = CopyOnWriteArrayList<WeightEntry>()
        val board = boardOver(entries)

        val first = board.setWeight("shared-key", "alpha", 3, "owner sets alpha", 0, "caller-a")
        val second = board.setWeight("shared-key", "alpha", 5, "owner sets weight again", 0, "caller-a")

        assertThat(listOf(first, second)).containsExactly(
            SetWeightOutcome.Written,
            SetWeightOutcome.KeyReused,
        )
        assertThat(entries).hasSize(1)
    }

    private fun boardOver(entries: CopyOnWriteArrayList<WeightEntry>): WeightBoard {
        val store = mock(WeightStore::class.java)
        given(store.entries()).willAnswer { entries.toList() }
        doAnswer {
            entries.add(it.getArgument<WeightEntry>(0))
            null
        }.`when`(store).append(any(WeightEntry::class.java) ?: WeightEntry("", 0, ""))
        return WeightBoard(store, mock(OpenClaimCounter::class.java), mock(AuditLog::class.java), mock(GitHubPort::class.java))
    }
}
