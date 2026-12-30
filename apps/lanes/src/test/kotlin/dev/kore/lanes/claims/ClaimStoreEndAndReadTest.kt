package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ClaimStoreEndAndReadTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `refuses to end a key that no claim holds with claim-not-found`() {
        val outcome = storeOn().end("c-999", EndReason.MERGED)

        assertThat(outcome).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.CLAIM_NOT_FOUND))
    }

    @Test
    fun `refuses to end an ended claim with another reason as claim-already-ended`() {
        val store = storeOn()
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(claim.key, EndReason.MERGED)

        val again = store.end(claim.key, EndReason.GIVEN_BACK)

        assertThat(again).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED))
        assertThat(store.byKey(claim.key)!!.endReason).isEqualTo(EndReason.MERGED)
    }

    @Test
    fun `keeps the first end unchanged when the same claim is ended again with another reason`() {
        val store = storeOn()
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(claim.key, EndReason.MERGED)
        val firstEnd = store.byKey(claim.key)!!

        store.end(claim.key, EndReason.SANDBOX_GONE)

        assertThat(store.byKey(claim.key)).isEqualTo(firstEnd)
    }

    @Test
    fun `keeps the new claim open when a late end for the old claim arrives after the leaf is claimed again`() {
        val store = storeOn()
        val old = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(old.key, EndReason.GIVEN_BACK)
        val new = (store.open(11, "sbx-2", Role.WORKER, "req-2", "holder") as ClaimOutcome.Done).claim
        val newClaimBefore = store.byKey(new.key)!!

        store.end(old.key, EndReason.GIVEN_BACK)

        val newClaimAfter = store.byKey(new.key)!!
        assertThat(newClaimAfter).isEqualTo(newClaimBefore)
        assertThat(store.list(ClaimFilter(open = true, leaf = 11)).map { it.key }).containsExactly(new.key)
    }

    @Test
    fun `adds one row for an end and leaves the open row as it was`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        val openRowBefore = jdbc.queryForMap("SELECT * FROM claims WHERE kind = 'open' AND claim_key = ?", claim.key)

        store.end(claim.key, EndReason.SANDBOX_GONE)

        val openRowAfter = jdbc.queryForMap("SELECT * FROM claims WHERE kind = 'open' AND claim_key = ?", claim.key)
        assertThat(openRowAfter).isEqualTo(openRowBefore)
        assertThat(jdbc.queryForObject("SELECT count(*) FROM claims", Int::class.java)).isEqualTo(2)
        assertThat(jdbc.queryForObject("SELECT count(*) FROM claims WHERE kind = 'open'", Int::class.java)).isEqualTo(1)
    }

    @Test
    fun `returns the same claim for a repeat end with the same reason, and holds one end row`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(claim.key, EndReason.MERGED)

        assertThat(store.end(claim.key, EndReason.MERGED)).isEqualTo(ClaimOutcome.Done(store.byKey(claim.key)!!))
        assertThat(jdbc.queryForObject("SELECT count(*) FROM claims WHERE kind = 'end'", Int::class.java)).isEqualTo(1)
    }

    @Test
    fun `reads the claims of one leaf with byLeaf and the open ones with list`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(first.key, EndReason.MERGED)
        val second = (store.open(11, "sbx-2", Role.LANE_LEAD, "req-2", "holder") as ClaimOutcome.Done).claim
        store.open(13, "sbx-3", Role.ENVOY, "req-3", "holder")

        assertThat(store.byLeaf(11).map { it.key }).containsExactly(first.key, second.key)
        assertThat(store.list(ClaimFilter(open = true, leaf = 11)).map { it.key }).containsExactly(second.key)
    }

    @Test
    fun `keeps the reason and the name of the one who ended the claim, and reads them through a new store on the same database`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val claim = (ClaimStore(jdbc, flagOn).open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        ClaimStore(jdbc, flagOn).end(claim.key, EndReason.GIVEN_BACK, "Worker is done", "envoy-azp/envoy-sub")

        val ended = ClaimStore(jdbc, flagOn).byKey(claim.key)!!

        assertThat(ended.endReason).isEqualTo(EndReason.GIVEN_BACK)
        assertThat(ended.reasonText).isEqualTo("Worker is done")
        assertThat(ended.endedBy).isEqualTo("envoy-azp/envoy-sub")
    }

    @Test
    fun `keeps the first reason and the first name when the same claim is ended again with another reason`() {
        val store = storeOn()
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") as ClaimOutcome.Done).claim
        store.end(claim.key, EndReason.GIVEN_BACK, "First reason", "holder-azp/holder-sub")

        val again = store.end(claim.key, EndReason.GIVEN_BACK, "Second reason", "envoy-azp/envoy-sub")

        assertThat(again).isEqualTo(ClaimOutcome.Done(store.byKey(claim.key)!!))
        assertThat(store.byKey(claim.key)!!.reasonText).isEqualTo("First reason")
        assertThat(store.byKey(claim.key)!!.endedBy).isEqualTo("holder-azp/holder-sub")
    }

    @Test
    fun `reads the product a claim was opened for, and no product for a claim made without one`() {
        val store = storeOn()
        val withProduct = (store.open(11, "sbx-1", Role.WORKER, "req-product", "holder", "alpha") as ClaimOutcome.Done).claim
        val plainKey = store.nextClaimKey()
        store.openWithKey(12, "sbx-2", Role.WORKER, "req-plain", plainKey, "holder")

        assertThat(store.productOf(withProduct.key)).isEqualTo("alpha")
        assertThat(store.productOf(plainKey)).isNull()
    }
}
