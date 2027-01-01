package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.githubRefusalBody
import dev.kore.lanes.github.missingLeafNextStep
import dev.kore.lanes.weights.LANES_WEIGHTS_FLAG
import dev.kore.lanes.weights.ListWeightsOutcome
import dev.kore.lanes.weights.ProductWeight
import dev.kore.lanes.weights.WeightBoard

interface ProductWeights {
    fun read(): WeightsRead
}

sealed interface WeightsRead {
    data class Done(val weights: List<ProductWeight>) : WeightsRead

    data class Refused(val code: String, val message: String, val next: String) : WeightsRead

    object Off : WeightsRead
}

class WeightBoardProductWeights(
    private val board: WeightBoard,
    private val flags: FlagSource,
) : ProductWeights {
    override fun read(): WeightsRead =
        if (!isOn(LANES_WEIGHTS_FLAG, flags)) {
            WeightsRead.Off
        } else {
            when (val outcome = board.listWeights()) {
                is ListWeightsOutcome.Done -> WeightsRead.Done(outcome.weights)
                is ListWeightsOutcome.Refused -> refused(outcome.result)
            }
        }

    private fun refused(result: GitHubResult.Refused): WeightsRead.Refused {
        val body = githubRefusalBody(result, leafNext = ::missingLeafNextStep)
        return WeightsRead.Refused(body.code, body.message, body.next)
    }
}
