package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ClaimStoreStoredRequestTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `stores a leaf-already-claimed refusal for a key and holder, and refuses another holder or another leaf`() {
        val store = storeOn()
        val holding = (store.open(11, "sbx-1", Role.WORKER, "req-holder", "holder-a") as ClaimOutcome.Done).claim

        assertThat(store.recordLeafAlreadyClaimed(11, "sbx-1", Role.WORKER, "req-held", "holder-b"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.recordLeafAlreadyClaimed(11, "sbx-1", Role.WORKER, "req-held", "holder-b"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        store.end(holding.key, EndReason.GIVEN_BACK)

        assertThat(store.storedOutcome("req-held", 11, Role.WORKER, "holder-b"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThatThrownBy { store.recordLeafAlreadyClaimed(11, "sbx-1", Role.WORKER, "req-held", "holder-a") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        assertThatThrownBy { store.recordLeafAlreadyClaimed(12, "sbx-1", Role.WORKER, "req-held", "holder-b") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
    }

    @Test
    fun `returns the same refusal for a repeat of a refused request after the leaf is free`() {
        val store = storeOn()
        val holder = (store.open(11, "sbx-1", Role.WORKER, "req-holder", "holder") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-2", Role.WORKER, "req-refused", "holder"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        store.end(holder.key, EndReason.GIVEN_BACK)
        val repeat = store.open(11, "sbx-2", Role.WORKER, "req-refused", "holder")

        assertThat(repeat).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.list()).hasSize(1)
        assertThat(store.list(ClaimFilter(open = true))).isEmpty()
    }

    @Test
    fun `returns the claim another request got for a repeat after that claim ends`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-first", "holder") as ClaimOutcome.Done).claim
        assertThat(store.open(11, "sbx-1", Role.WORKER, "req-second", "holder")).isEqualTo(ClaimOutcome.Done(first))

        store.end(first.key, EndReason.MERGED)
        val repeat = store.open(11, "sbx-1", Role.WORKER, "req-second", "holder")

        assertThat(repeat).isEqualTo(ClaimOutcome.Done(store.byKey(first.key)!!))
        assertThat((repeat as ClaimOutcome.Done).claim.endReason).isEqualTo(EndReason.MERGED)
        assertThat(store.list()).hasSize(1)
        assertThat(store.list(ClaimFilter(open = true))).isEmpty()
    }

    @Test
    fun `returns the stored claim of a repeated request while another claim holds the leaf`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-first", "holder") as ClaimOutcome.Done).claim
        store.open(11, "sbx-1", Role.WORKER, "req-second", "holder")
        store.end(first.key, EndReason.GIVEN_BACK)
        val next = (store.open(11, "sbx-3", Role.WORKER, "req-third", "holder") as ClaimOutcome.Done).claim

        val repeat = store.open(11, "sbx-1", Role.WORKER, "req-second", "holder")

        assertThat(repeat).isEqualTo(ClaimOutcome.Done(store.byKey(first.key)!!))
        assertThat(store.byKey(next.key)!!.endedAt).isNull()
        assertThat(store.list(ClaimFilter(open = true, leaf = 11)).map { it.key }).containsExactly(next.key)
    }

    @Test
    fun `refuses a repeated refused request that asks for another leaf, sandbox or role`() {
        val store = storeOn()
        val holder = (store.open(11, "sbx-1", Role.WORKER, "req-holder", "holder") as ClaimOutcome.Done).claim
        store.open(11, "sbx-2", Role.WORKER, "req-refused", "holder")
        store.end(holder.key, EndReason.GIVEN_BACK)

        assertThatThrownBy { store.open(12, "sbx-2", Role.WORKER, "req-refused", "holder") }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("req-refused")
            .hasMessageContaining("leaf 11")
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `refuses a repeated request when another holder sends the same key`() {
        val store = storeOn()
        val claim = (store.open(11, "sbx-1", Role.WORKER, "req-holder", "holder-a") as ClaimOutcome.Done).claim

        assertThatThrownBy { store.storedOutcome("req-holder", 11, Role.WORKER, "holder-b") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        assertThatThrownBy { store.storedOutcomeByRequest("req-holder", null, "sbx-1", "holder-b") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        assertThatThrownBy { store.open(11, "sbx-1", Role.WORKER, "req-holder", "holder-b") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        assertThat(store.byKey(claim.key)!!.holder).isEqualTo("holder-a")
    }

    @Test
    fun `does not return the open claim to another holder on the same sandbox and role`() {
        val store = storeOn()
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-first", "holder-a") as ClaimOutcome.Done).claim

        val other = store.open(11, "sbx-1", Role.WORKER, "req-other", "holder-b")

        assertThat(other).isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.list(ClaimFilter(open = true, leaf = 11)).map { it.key }).containsExactly(first.key)
    }

    @Test
    fun `returns the stored claim or refusal of a next-claim request for the same product, sandbox and role worker`() {
        val store = storeOn()
        val claim =
            (store.open(11, "sbx-1", Role.WORKER, "req-next-done", "holder", product = "alpha") as ClaimOutcome.Done).claim
        assertThat(store.storedOutcomeByRequest("req-next-done", "alpha", "sbx-1", "holder"))
            .isEqualTo(ClaimOutcome.Done(claim))

        store.open(12, "sbx-2", Role.WORKER, "req-next-holder", "holder")
        assertThat(store.open(12, "sbx-1", Role.WORKER, "req-next-refused", "holder", product = "alpha"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
        assertThat(store.storedOutcomeByRequest("req-next-refused", "alpha", "sbx-1", "holder"))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))
    }

    @Test
    fun `returns null for a next-claim request ID it never stored`() {
        assertThat(storeOn().storedOutcomeByRequest("req-unknown", "alpha", "sbx-1", "holder")).isNull()
    }

    @Test
    fun `refuses a next-claim request ID it stored for another sandbox or a role other than worker`() {
        val store = storeOn()
        store.open(11, "sbx-1", Role.WORKER, "req-next-worker", "holder", product = "alpha")
        assertThatThrownBy { store.storedOutcomeByRequest("req-next-worker", "alpha", "sbx-2", "holder") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
        store.open(12, "sbx-1", Role.ENVOY, "req-next-envoy", "holder", product = "alpha")
        assertThatThrownBy { store.storedOutcomeByRequest("req-next-envoy", "alpha", "sbx-1", "holder") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
    }

    @Test
    fun `stores the product of a next-claim request and refuses the same key for another product`() {
        val store = storeOn()
        val claim =
            (store.open(11, "sbx-1", Role.WORKER, "req-next-product", "holder", product = "alpha") as ClaimOutcome.Done).claim

        assertThat(store.storedOutcomeByRequest("req-next-product", "alpha", "sbx-1", "holder"))
            .isEqualTo(ClaimOutcome.Done(claim))
        assertThatThrownBy { store.storedOutcomeByRequest("req-next-product", "beta", "sbx-1", "holder") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
            .hasMessageContaining("alpha")
            .hasMessageContaining("beta")
    }

    @Test
    fun `refuses a next-claim key on a direct claim that asks for no product`() {
        val store = storeOn()
        store.open(11, "sbx-1", Role.WORKER, "req-next-only", "holder", product = "alpha")

        assertThatThrownBy { store.storedOutcome("req-next-only", 11, "sbx-1", Role.WORKER, "holder") }
            .isInstanceOf(ClaimRequestIdReused::class.java)
            .hasMessageContaining("alpha")
    }
}
