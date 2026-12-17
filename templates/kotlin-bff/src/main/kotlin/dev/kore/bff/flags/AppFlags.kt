package dev.kore.bff.flags

import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.contrib.providers.ofrep.OfrepProviderOptions
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap

class AppFlags(private val provider: FeatureProvider) {
    private val answers = ConcurrentHashMap<Answer, Boolean>()

    fun isOn(flag: String, targetingKey: String): Boolean =
        answers.computeIfAbsent(Answer(flag, targetingKey)) { firstRead(it) }

    private fun firstRead(answer: Answer): Boolean {
        val evaluation = provider.getBooleanEvaluation(
            answer.flag,
            OFF,
            ImmutableContext(answer.targetingKey),
        )
        val value = evaluation.value
        return if (evaluation.errorCode == null && value != null) value else OFF
    }

    private data class Answer(val flag: String, val targetingKey: String)

    companion object {
        private const val OFF = false
        private val CONNECT_TIMEOUT: Duration = Duration.ofMillis(300)
        private val READ_TIMEOUT: Duration = Duration.ofMillis(500)

        fun withOfrep(baseUrl: String): AppFlags =
            AppFlags(
                OfrepProvider.constructProvider(
                    OfrepProviderOptions.builder()
                        .baseUrl(baseUrl)
                        .connectTimeout(CONNECT_TIMEOUT)
                        .requestTimeout(READ_TIMEOUT)
                        .build(),
                ),
            )
    }
}
