package dev.kore.lanes.weights

import dev.kore.lanes.github.GitHubResult
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OpenClaimsTest {
    @Test
    fun `counts no open claim for any product until the claim store lands`() {
        assertThat(ZeroOpenClaimCounter().openClaimsByProduct()).isEqualTo(GitHubResult.Done(emptyMap<String, Int>()))
    }
}
