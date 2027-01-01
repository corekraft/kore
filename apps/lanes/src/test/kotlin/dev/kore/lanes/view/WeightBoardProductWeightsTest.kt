package dev.kore.lanes.view

import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.missingLeafNextStep
import dev.kore.lanes.weights.ListWeightsOutcome
import dev.kore.lanes.weights.ProductWeight
import dev.kore.lanes.weights.WeightBoard
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions

class WeightBoardProductWeightsTest {
    private val board = mock(WeightBoard::class.java)
    private val weights = WeightBoardProductWeights(board) { flagName -> flagName == "lanes-weights" }

    @Test
    fun `reads the products with their weight, share and real share from the weights call`() {
        val listed = listOf(ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 0.5, version = 1))
        given(board.listWeights()).willReturn(ListWeightsOutcome.Done(listed))

        assertThat(weights.read()).isEqualTo(WeightsRead.Done(listed))
    }

    @Test
    fun `reads nothing from the weights call while lanes-weights is off`() {
        val offWeights = WeightBoardProductWeights(board) { false }

        assertThat(offWeights.read()).isEqualTo(WeightsRead.Off)
        verifyNoInteractions(board)
    }

    @Test
    fun `reads the code, the message and the next step when the weights call refuses`() {
        given(board.listWeights()).willReturn(
            ListWeightsOutcome.Refused(GitHubResult.Refused("github-unavailable", "GitHub did not answer.")),
        )

        assertThat(weights.read()).isEqualTo(
            WeightsRead.Refused(
                "github-unavailable",
                "GitHub did not answer.",
                "Read the message. Do the fix that it names, then call this route again. " +
                    "If GitHub did not answer, retry later.",
            ),
        )
    }

    @Test
    fun `reads the next step that names the leaf with no issue when the weights call refuses on that leaf`() {
        given(board.listWeights()).willReturn(
            ListWeightsOutcome.Refused(GitHubResult.Refused("issue-not-found", "m", leaf = 7)),
        )

        assertThat(weights.read()).isEqualTo(
            WeightsRead.Refused("issue-not-found", "m", missingLeafNextStep(7)),
        )
    }
}
