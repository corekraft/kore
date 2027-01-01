package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubResult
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

        assertThat(counts).isEqualTo(GitHubResult.Done(mapOf("alpha" to 2, "beta" to 1)))
    }

    @Test
    fun `counts only open worker claims, and not lane-lead or envoy claims`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(store.list(ClaimFilter(open = true))).willReturn(
            listOf(
                claim(11, Role.WORKER),
                claim(12, Role.LANE_LEAD),
                claim(13, Role.ENVOY),
                claim(14, Role.WORKER),
            ),
        )

        val count = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openWorkerClaimCount()

        assertThat(count).isEqualTo(GitHubResult.Done(2))
    }

    @Test
    fun `refuses the worker claim count with not-enabled and names lanes-claims while the flag is off`() {
        val counter = ClaimStoreOpenClaimCounter(storeProvider, port) { false }

        val result = counter.openWorkerClaimCount()

        assertThat(result).isInstanceOf(GitHubResult.Refused::class.java)
        val refusal = result as GitHubResult.Refused
        assertThat(refusal.code).isEqualTo("not-enabled")
        assertThat(refusal.message).contains("lanes-claims")
        verifyNoInteractions(storeProvider, store)
    }

    @Test
    fun `refuses the worker claim count with no-durable-store when the claim store is not available`() {
        given(storeProvider.getIfUnique()).willReturn(null)

        assertThat(ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openWorkerClaimCount())
            .isEqualTo(
                GitHubResult.Refused(
                    code = "no-durable-store",
                    message = "This Lanes install has no claim database",
                ),
            )
    }

    @Test
    fun `passes the GitHub refusal to the caller when the read of a claimed leaf fails`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        given(store.list(ClaimFilter(open = true))).willReturn(listOf(claim(99, Role.WORKER)))

        val result = ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openClaimsByProduct()

        assertThat(result).isEqualTo(
            GitHubResult.Refused(
                code = "issue-not-found",
                message = "Issue 99 is not held by the fake. Call hold(99) in the test before this call.",
                leaf = 99,
            ),
        )
    }

    @Test
    fun `returns no counts and reads no claim while the lanes-claims flag is off`() {
        val counter = ClaimStoreOpenClaimCounter(storeProvider, port) { false }

        assertThat(counter.openClaimsByProduct()).isEqualTo(GitHubResult.Done(emptyMap<String, Int>()))
        verifyNoInteractions(storeProvider, store)
    }

    @Test
    fun `refuses the count with no-durable-store when the claim store is not available`() {
        given(storeProvider.getIfUnique()).willReturn(null)

        assertThat(ClaimStoreOpenClaimCounter(storeProvider, port, flagOn).openClaimsByProduct())
            .isEqualTo(
                GitHubResult.Refused(
                    code = "no-durable-store",
                    message = "This Lanes install has no claim database",
                ),
            )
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
