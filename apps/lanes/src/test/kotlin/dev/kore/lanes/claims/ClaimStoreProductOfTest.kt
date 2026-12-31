package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ClaimStoreProductOfTest {
    private val flagOn: FlagSource = { true }

    @Test
    fun `gives the claim back to the envoy of the opening product when a repeat request stored no product`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        val claim = (store.open(11, "sbx-1", Role.ENVOY, "req-open", "holder", "alpha") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-1", Role.ENVOY, "req-a-repeat", "holder", null)).isEqualTo(ClaimOutcome.Done(claim))
        jdbc.execute("CLUSTER claim_requests USING claim_requests_pkey")

        assertThat(store.productOf(claim.key)).isEqualTo("alpha")
    }

    @Test
    fun `keeps the opening product as the product of the claim when a repeat request stored another product`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        val claim = (store.open(11, "sbx-1", Role.ENVOY, "req-open", "holder", "alpha") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-1", Role.ENVOY, "req-a-repeat", "holder", "beta")).isEqualTo(ClaimOutcome.Done(claim))
        jdbc.execute("CLUSTER claim_requests USING claim_requests_pkey")

        assertThat(store.productOf(claim.key)).isEqualTo("alpha")
    }
}
