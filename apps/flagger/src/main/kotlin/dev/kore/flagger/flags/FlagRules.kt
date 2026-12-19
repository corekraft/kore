package dev.kore.flagger.flags

import dev.kore.flagger.evaluation.Evaluator
import dev.kore.flagger.evaluation.MAX_PERCENTAGE
import dev.kore.flagger.evaluation.MIN_PERCENTAGE

object FlagRules {
    fun requireStage(stage: Int) {
        require(stage in 0..Evaluator.ALL_USERS_STAGE) {
            "The stage $stage is outside 0 to ${Evaluator.ALL_USERS_STAGE}. Use a stage from 0 to ${Evaluator.ALL_USERS_STAGE}."
        }
    }

    fun requireSource(source: String) {
        require(source == "file" || source == "service") {
            "The source \"$source\" is not known. Use \"file\" or \"service\"."
        }
    }

    fun requireKind(kind: String) {
        require(kind == "staged" || kind == Evaluator.BOOLEAN_KIND) {
            "The kind \"$kind\" is not known. Use \"staged\" or \"boolean\"."
        }
    }

    fun requireMaxPercentage(maximum: Int) {
        require(maximum in MIN_PERCENTAGE..MAX_PERCENTAGE) {
            "The maximum percentage $maximum is outside $MIN_PERCENTAGE to $MAX_PERCENTAGE. Use a maximum from $MIN_PERCENTAGE to $MAX_PERCENTAGE."
        }
    }

    fun requirePercentage(percentage: Int?, maximum: Int) {
        if (percentage == null) return
        require(percentage in MIN_PERCENTAGE..maximum) {
            "The percentage $percentage is outside $MIN_PERCENTAGE to $maximum, the maximum of this flag. Use a percentage from $MIN_PERCENTAGE to $maximum."
        }
    }
}
