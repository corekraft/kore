package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class GitHubPortOpenLeavesContract {
    protected abstract fun portForListingOpenLeaves(): GitHubPort

    @Test
    fun `lists open leaves of product`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(
            GitHubResult.Done(
                listOf(
                    OpenLeaf(21, listOf("product-alpha", "shape:impl")),
                    OpenLeaf(22, listOf("product-alpha")),
                ),
            ),
        )
    }
}
