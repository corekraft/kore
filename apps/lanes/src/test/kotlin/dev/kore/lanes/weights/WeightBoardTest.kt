package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions

class WeightBoardTest {
    private val store = mock(WeightStore::class.java)
    private val claims = mock(OpenClaimCounter::class.java)
    private val audit = mock(AuditLog::class.java)
    private val board = WeightBoard(store, claims, audit)

    @BeforeEach
    fun storeNoWeightsAndNoClaims() {
        given(store.currentWeights()).willReturn(emptyMap())
        given(store.entries()).willReturn(emptyList())
        given(claims.openClaimsByProduct()).willReturn(emptyMap())
    }

    @Test
    fun `appends the weight of a product to the store with its reason`() {
        board.setWeight("alpha", 3, "a reason")

        verify(store).append(WeightEntry("alpha", 3, "a reason"))
    }

    @Test
    fun `writes one audit entry for a change of weight from 0 to 3, with the reason`() {
        board.setWeight("alpha", 3, "owner sets alpha")

        verify(audit).audit(caller = "set-weight", subject = "weight/alpha", before = "0", after = "3", reason = "owner sets alpha")
    }

    @Test
    fun `keeps the weight unchanged when the audit write fails, and the same call again stores the weight and one entry`() {
        doThrow(IllegalStateException("the audit store is down"))
            .doNothing()
            .`when`(audit).audit(anyString(), anyString(), anyString(), anyString(), anyString())

        assertThatThrownBy { board.setWeight("alpha", 3, "owner sets alpha") }.isInstanceOf(IllegalStateException::class.java)
        verify(store, never()).append(WeightEntry("alpha", 3, "owner sets alpha"))

        board.setWeight("alpha", 3, "owner sets alpha")

        verify(store).append(WeightEntry("alpha", 3, "owner sets alpha"))
        verify(audit, times(2)).audit(anyString(), anyString(), anyString(), anyString(), anyString())
    }

    @Test
    fun `writes no second audit entry for a repeat of the same weight with the same reason`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        given(store.entries()).willReturn(listOf(WeightEntry("alpha", 3, "owner sets alpha")))

        board.setWeight("alpha", 3, "owner sets alpha")

        verifyNoInteractions(audit)
        verify(store, never()).append(WeightEntry("alpha", 3, "owner sets alpha"))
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
}
