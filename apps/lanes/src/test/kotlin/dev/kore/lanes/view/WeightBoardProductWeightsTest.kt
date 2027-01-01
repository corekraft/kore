package dev.kore.lanes.view

import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.weights.ListWeightsOutcome
import dev.kore.lanes.weights.ProductWeight
import dev.kore.lanes.weights.WeightBoard
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class WeightBoardProductWeightsTest {
    private val board = mock(WeightBoard::class.java)
    private val weights = WeightBoardProductWeights(board)

    @Test
    fun `reads the products with their weight and real share from the weights call`() {
        val listed = listOf(ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.5, version = 1))
        given(board.listWeights()).willReturn(ListWeightsOutcome.Done(listed))

        assertThat(weights.read()).isEqualTo(WeightsRead.Done(listed))
    }

    @Test
    fun `reads the code and the message when the weights call refuses`() {
        given(board.listWeights()).willReturn(
            ListWeightsOutcome.Refused(GitHubResult.Refused("github-unavailable", "GitHub did not answer.")),
        )

        assertThat(weights.read()).isEqualTo(
            WeightsRead.Refused("github-unavailable", "GitHub did not answer."),
        )
    }
}
