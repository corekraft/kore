package dev.kore.flagger.rollout

import dev.kore.flagger.evaluation.Evaluator
import kotlin.math.floor

enum class SampleRatio(val wire: String) {
    PASSED("passed"),
    FAILED("failed"),
    NOT_TESTABLE("not testable"),
    NOT_APPLICABLE("not applicable"),
}

const val SAMPLE_RATIO_ALPHA = 0.001

private const val MIN_EXPECTED_USERS_PER_GROUP = 8L
private const val RELATIVE_TOLERANCE = 1e-7

fun sampleRatioOf(stage: Int, percentage: Int?, treatedUsers: Int, controlUsers: Int): SampleRatio {
    if (stage < Evaluator.PERCENTAGE_STAGE || percentage == null) return SampleRatio.NOT_APPLICABLE
    val trials = treatedUsers + controlUsers
    val minimum = MIN_EXPECTED_USERS_PER_GROUP * 100
    if (trials.toLong() * percentage < minimum || trials.toLong() * (100 - percentage) < minimum) {
        return SampleRatio.NOT_TESTABLE
    }
    val pValue = exactTwoSidedPValue(trials, treatedUsers, percentage)
    return if (pValue <= SAMPLE_RATIO_ALPHA) SampleRatio.FAILED else SampleRatio.PASSED
}

fun exactTwoSidedPValue(trials: Int, successes: Int, percent: Int): Double {
    require(percent in 1..99) {
        "The binomial test needs a percentage from 1 to 99, and it is $percent. Check the percentage of the flag before the sample ratio."
    }
    require(successes in 0..trials) {
        "The treated count $successes must be from 0 to the $trials users of the record. Post the counts of the record."
    }
    val odds = percent.toDouble() / (100 - percent)
    val mode = floor(trials.toDouble() * percent / 100).toInt().coerceIn(0, trials)
    val weights = DoubleArray(trials + 1)
    weights[mode] = 1.0
    for (j in mode until trials) {
        weights[j + 1] = weights[j] * (trials - j) / (j + 1) * odds
    }
    for (j in mode downTo 1) {
        weights[j - 1] = weights[j] * j / ((trials - j + 1) * odds)
    }
    val threshold = weights[successes] * (1 + RELATIVE_TOLERANCE)
    return weights.filter { it <= threshold }.sum() / weights.sum()
}
