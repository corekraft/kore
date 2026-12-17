package dev.kore.bff.flags

import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import java.util.concurrent.ConcurrentHashMap

class AppFlags(private val provider: FeatureProvider) {
    private val goodAnswers = ConcurrentHashMap<Answer, Boolean>()

    fun isOn(flag: String, targetingKey: String): Boolean =
        goodAnswers[Answer(flag, targetingKey)] ?: OFF

    fun refresh(flag: String, targetingKey: String) {
        val evaluation = provider.getBooleanEvaluation(flag, OFF, ImmutableContext(targetingKey))
        val value = evaluation.value
        if (evaluation.errorCode == null && value != null) {
            goodAnswers[Answer(flag, targetingKey)] = value
        }
    }

    private data class Answer(val flag: String, val targetingKey: String)

    private companion object {
        const val OFF = false
    }
}
