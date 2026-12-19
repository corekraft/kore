package dev.kore.flagger.rollout

enum class AudienceGroup { TREATED, CONTROL }

enum class EvaluationErrorKind { PROVIDER_FATAL, PARSE_ERROR, FLAG_NOT_FOUND }

data class EvaluationError(val group: AudienceGroup, val kind: EvaluationErrorKind)

data class HardRuleInput(val treatedUsers: Int, val evaluationErrors: List<EvaluationError>)

enum class HardRuleVerdict { REFUTED, INCONCLUSIVE }

fun recomputeHardRuleVerdict(input: HardRuleInput): HardRuleVerdict =
    if (input.evaluationErrors.any { it.group == AudienceGroup.TREATED }) HardRuleVerdict.REFUTED else HardRuleVerdict.INCONCLUSIVE
