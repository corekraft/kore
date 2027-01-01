package dev.kore.lanes.view

import dev.kore.lanes.weights.ListWeightsOutcome
import dev.kore.lanes.weights.ProductWeight
import dev.kore.lanes.weights.WeightBoard

interface ProductWeights {
    fun read(): WeightsRead
}

sealed interface WeightsRead {
    data class Done(val weights: List<ProductWeight>) : WeightsRead

    data class Refused(val code: String, val message: String) : WeightsRead
}

class WeightBoardProductWeights(
    private val board: WeightBoard,
) : ProductWeights {
    override fun read(): WeightsRead = when (val outcome = board.listWeights()) {
        is ListWeightsOutcome.Done -> WeightsRead.Done(outcome.weights)
        is ListWeightsOutcome.Refused -> WeightsRead.Refused(outcome.result.code, outcome.result.message)
    }
}
