package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider

class ClaimStoreOpenClaimCounterTest {
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val store = mock(ClaimStore::class.java)
    private val port = FakeGitHubPort()
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-claims" }

    @Test
    fun `counts open worker claims by the product label of each leaf`() {
        port.hold(11, labels = listOf("product-alpha"))
        port.hold(12, labels = listOf("product-alpha"))
        port.hold(13, labels = listOf("product-beta"))
        port.hold(14, labels = listOf("product-beta"))
        given(storeProvider.getIfUnique()).willReturn(store)
        given(store.list(ClaimFilter(open = true))).willReturn(
            listOf(
                claim(11, Role.WORKER),
                claim(12, Role.WORKER),
                claim(13, Role.ENVOY),
                claim(14, Role.WORKER),
            ),
        )

        val counts = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openClaimsByProduct()

        assertThat(counts).containsExactlyInAnyOrderEntriesOf(mapOf("alpha" to 2, "beta" to 1))
    }

    @Test
    fun `returns no counts and reads no claim while the lanes-claims flag is off`() {
        val counter = ClaimStoreOpenClaimCounter(storeProvider, port) { false }

        assertThat(counter.openClaimsByProduct()).isEmpty()
        verifyNoInteractions(storeProvider, store)
    }

    @Test
    fun `returns no counts when the claim store is not available`() {
        given(storeProvider.getIfUnique()).willReturn(null)

        assertThat(ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openClaimsByProduct()).isEmpty()
    }

    private fun claim(leaf: Int, role: Role) =
        Claim(
            key = "c-$leaf",
            leaf = leaf,
            sandbox = "sbx-1",
            role = role,
            startedAt = Instant.EPOCH,
            endedAt = null,
            endReason = null,
        )
}
