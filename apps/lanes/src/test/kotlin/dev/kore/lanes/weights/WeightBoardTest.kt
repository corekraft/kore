package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions

class WeightBoardTest {
    private val store = mock(WeightStore::class.java)
    private val claims = mock(OpenClaimCounter::class.java)
    private val keys = mock(CompletedKeyStore::class.java)
    private val board = WeightBoard(store, claims, keys)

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
        verifyNoInteractions(keys)
    }

    @Test
    fun `stores the weight of a product that never had one at version 0, and records its key`() {
        val outcome = board.setWeight("key-1", "alpha", 3, "a reason", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "a reason"))
        verify(keys).find("key-1")
        verify(keys).record("key-1", CompletedSetWeight("alpha", 3, "a reason", 0))
        verifyNoMoreInteractions(store, keys)
    }

    @Test
    fun `stores a change of weight from the version that is current, and records its key with that version`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "first")))

        val outcome = board.setWeight("key-2", "alpha", 5, "second", 1)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 5, "second"))
        verify(keys).find("key-2")
        verify(keys).record("key-2", CompletedSetWeight("alpha", 5, "second", 1))
        verifyNoMoreInteractions(store, keys)
    }

    @Test
    fun `writes no entry and no new version for a repeat of the latest weight and reason, and records its key`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x")))

        val outcome = board.setWeight("key-3", "alpha", 3, "x", 1)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Unchanged)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verify(keys).find("key-3")
        verify(keys).record("key-3", CompletedSetWeight("alpha", 3, "x", 1))
        verifyNoMoreInteractions(store, keys)
    }

    @Test
    fun `compares with the latest entry of the weight store, so a change back to an older weight is stored`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-4", "alpha", 3, "x", 2)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Written)
        verify(store).entries()
        verify(store).append(WeightEntry("alpha", 3, "x"))
        verify(keys).find("key-4")
        verify(keys).record("key-4", CompletedSetWeight("alpha", 3, "x", 2))
        verifyNoMoreInteractions(store, keys)
    }

    @Test
    fun `keeps the key unrecorded when the weight write fails, so a retry with the same key stores the weight`() {
        doThrow(IllegalStateException("the weight store is down"))
            .doNothing()
            .`when`(store).append(anyEntry())

        assertThatThrownBy { board.setWeight("key-5", "alpha", 3, "x", 0) }
            .isInstanceOf(IllegalStateException::class.java)
        verify(keys, never()).record(anyString(), anyCompleted())

        given(store.entries()).willReturn(emptyList())
        val retry = board.setWeight("key-5", "alpha", 3, "x", 0)

        assertThat(retry).isEqualTo(SetWeightOutcome.Written)
        verify(store, times(2)).append(WeightEntry("alpha", 3, "x"))
        verify(keys, times(1)).record("key-5", CompletedSetWeight("alpha", 3, "x", 0))
    }

    @Test
    fun `answers a second send of a completed key as repeated, and writes nothing`() {
        given(keys.find("key-6")).willReturn(CompletedSetWeight("alpha", 3, "x", 0))

        val outcome = board.setWeight("key-6", "alpha", 3, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(keys).find("key-6")
        verifyNoInteractions(store)
        verifyNoMoreInteractions(keys)
    }

    @Test
    fun `answers a late repeat of a completed key as repeated while a newer weight stands, and writes nothing`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))
        given(keys.find("key-7")).willReturn(CompletedSetWeight("alpha", 3, "x", 0))

        val outcome = board.setWeight("key-7", "alpha", 3, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.Repeated)
        verify(keys).find("key-7")
        verifyNoInteractions(store)
        verifyNoMoreInteractions(keys)
    }

    @Test
    fun `refuses a completed key that comes with other content, and writes nothing`() {
        given(keys.find("key-8")).willReturn(CompletedSetWeight("alpha", 3, "x", 0))

        val outcome = board.setWeight("key-8", "alpha", 5, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.KeyReused)
        verify(keys).find("key-8")
        verifyNoInteractions(store)
        verifyNoMoreInteractions(keys)
    }

    @Test
    fun `refuses a new key with a version that is not current, reports the current version, and keeps the newer weight`() {
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "x"), WeightEntry("alpha", 5, "y")))

        val outcome = board.setWeight("key-9", "alpha", 3, "x", 0)

        assertThat(outcome).isEqualTo(SetWeightOutcome.StaleVersion(current = 2))
        verify(keys).find("key-9")
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verify(keys, never()).record(anyString(), anyCompleted())
        verifyNoMoreInteractions(store, keys)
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

    private fun anyCompleted(): CompletedSetWeight = any(CompletedSetWeight::class.java)
        ?: CompletedSetWeight("", 0, "", 0)
}
