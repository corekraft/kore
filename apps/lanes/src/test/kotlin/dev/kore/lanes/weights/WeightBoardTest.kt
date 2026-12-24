package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions

class WeightBoardTest {
    private val store = mock(WeightStore::class.java)
    private val claims = mock(OpenClaimCounter::class.java)
    private val board = WeightBoard(store, claims)

    @BeforeEach
    fun storeNoWeightsAndNoClaims() {
        given(store.entries()).willReturn(emptyList())
        given(store.currentWeights()).willReturn(emptyMap())
        given(claims.openClaimsByProduct()).willReturn(emptyMap())
    }

    @Test
    fun `appends the weight of a product to the store with its reason, without a key`() {
        board.setWeight("alpha", 3, "a reason")

        verify(store).append(WeightEntry("alpha", 3, "a reason"))
    }

    @Test
    fun `stores the weight of a product that never had one at version 0, on one entry with its key and version`() {
        val outcome = board.setWeight("key-1", "alpha", 3, "a reason", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "a reason", key = "key-1", version = 0))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `stores a change of weight from the version that is current, on one entry with its key and that version`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "first")))

        val outcome = board.setWeight("key-2", "alpha", 5, "second", 1)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 5, "second", key = "key-2", version = 1))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `keeps the key of a repeat of the latest weight and reason on an entry marked as no change, and no new version`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x")))

        val outcome = board.setWeight("key-3", "alpha", 3, "x", 1)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Unchanged)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "x", key = "key-3", version = 1, changed = false))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `compares with the latest entry of the weight store, so a change back to an older weight is stored`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-4", "alpha", 3, "x", 2)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "x", key = "key-4", version = 2))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `keeps the weight unwritten when the write fails, so a retry with the same key stores it`() {
        doThrow(IllegalStateException("the weight store is down"))
            .doNothing()
            .`when`(store).append(anyEntry())

        assertThatThrownBy { board.setWeight("key-5", "alpha", 3, "x", 0) }
            .isInstanceOf(IllegalStateException::class.java)

        val retry = board.setWeight("key-5", "alpha", 3, "x", 0)

        assertThat(retry).isEqualTo(SetWeightOutcome.Written)
        verify(store, times(2)).append(WeightEntry("alpha", 3, "x", key = "key-5", version = 0))
    }

    @Test
    fun `answers a retry that comes after the weight was stored before the stop as repeated, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-10", version = 0)))

        val retry = board.setWeight("key-10", "alpha", 3, "x", 0)

        assertThat(retry).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `answers a second send of a stored key as repeated, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-6", version = 0)))

        val outcome = board.setWeight("key-6", "alpha", 3, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `answers a late repeat of a stored key as repeated while a newer weight stands, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(WeightEntry("alpha", 3, "x", key = "key-7", version = 0), WeightEntry("alpha", 5, "y")),
        )

        val outcome = board.setWeight("key-7", "alpha", 3, "x", 0)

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
                WeightEntry("alpha", 3, "x", key = "key-11", version = 1, changed = false),
                WeightEntry("alpha", 5, "y"),
            ),
        )

        val outcome = board.setWeight("key-11", "alpha", 3, "x", 1)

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
                WeightEntry("alpha", 3, "x", key = "key-12", version = 1, changed = false),
            ),
        )

        val outcome = board.setWeight("key-12", "alpha", 5, "x", 1)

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
                WeightEntry("alpha", 3, "x", key = "key-13", version = 1, changed = false),
            ),
        )

        val outcome = board.setWeight("key-14", "alpha", 5, "y", 1)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 5, "y", key = "key-14", version = 1))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `refuses a stored key that comes with other content, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x", key = "key-8", version = 0)))

        val outcome = board.setWeight("key-8", "alpha", 5, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.KeyReused)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `refuses a new key with a version that is not current, reports the current version, and keeps the newer weight`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-9", "alpha", 3, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.StaleVersion(current = 2))
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `shows each product with its weight and its share of all the weights`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))

        assertThat(board.listWeights()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.0),
            ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.0),
        )
    }

    @Test
    fun `shows a share of zero for every product while the total of the weights is zero`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 0L, "beta" to 0L))

        assertThat(board.listWeights()).containsExactly(
            ProductWeight(product = "alpha", weight = 0, share = 0.0, realShare = 0.0),
            ProductWeight(product = "beta", weight = 0, share = 0.0, realShare = 0.0),
        )
    }

    @Test
    fun `shows each product with its real share of the open claims`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L, "beta" to 1L))
        given(claims.openClaimsByProduct()).willReturn(mapOf("alpha" to 1, "beta" to 3))

        assertThat(board.listWeights()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.25),
            ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.75),
        )
    }

    @Test
    fun `shows a real share of zero for every product while the claim port counts no open claim`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))

        assertThat(board.listWeights()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0),
        )
    }

    @Test
    fun `lists a product that holds an open claim but has no weight, with weight zero`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        given(claims.openClaimsByProduct()).willReturn(mapOf("beta" to 2))

        assertThat(board.listWeights()).containsExactly(
            ProductWeight(product = "alpha", weight = 3, share = 1.0, realShare = 0.0),
            ProductWeight(product = "beta", weight = 0, share = 0.0, realShare = 1.0),
        )
    }

    @Test
    fun `lists the products in the order of their slug`() {
        given(store.currentWeights()).willReturn(mapOf("beta" to 1L, "alpha" to 1L))

        assertThat(board.listWeights().map { it.product }).containsExactly("alpha", "beta")
    }

    private fun anyEntry(): WeightEntry = any(WeightEntry::class.java) ?: WeightEntry("", 0, "")
}
