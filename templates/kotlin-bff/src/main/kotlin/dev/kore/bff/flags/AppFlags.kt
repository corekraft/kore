package dev.kore.bff.flags

import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.contrib.providers.ofrep.OfrepProviderOptions
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class AppFlags(
    private val provider: FeatureProvider,
    private val now: () -> Instant = { Instant.now() },
) {
    private val answers = ConcurrentHashMap<Answer, Entry>()

    fun isOn(flag: String, targetingKey: String): Boolean {
        val entry = answers.computeIfAbsent(Answer(flag, targetingKey)) { firstRead(it) }
        val current = now()
        entry.readAt = current
        return entry.valueAt(current)
    }

    fun refresh() {
        val current = now()
        for ((answer, entry) in answers) {
            if (Duration.between(entry.readAt, current) >= READ_WINDOW) continue
            val value = evaluate(answer) ?: continue
            entry.good = Good(value, current)
        }
    }

    fun startRefresh(scheduler: ScheduledExecutorService) {
        scheduler.scheduleAtFixedRate(
            { refresh() },
            REFRESH_EVERY.seconds,
            REFRESH_EVERY.seconds,
            TimeUnit.SECONDS,
        )
    }

    private fun firstRead(answer: Answer): Entry {
        val current = now()
        val value = evaluate(answer)
        return Entry(readAt = current, good = value?.let { Good(it, current) })
    }

    private fun evaluate(answer: Answer): Boolean? {
        val evaluation = provider.getBooleanEvaluation(
            answer.flag,
            OFF,
            ImmutableContext(answer.targetingKey),
        )
        return if (evaluation.errorCode == null) evaluation.value else null
    }

    private fun Entry.valueAt(current: Instant): Boolean {
        val kept = good ?: return OFF
        return if (Duration.between(kept.at, current) < LAST_GOOD_FOR) kept.value else OFF
    }

    private data class Answer(val flag: String, val targetingKey: String)

    private class Entry(
        @Volatile var readAt: Instant,
        @Volatile var good: Good?,
    )

    private data class Good(val value: Boolean, val at: Instant)

    companion object {
        private const val OFF = false
        private val CONNECT_TIMEOUT: Duration = Duration.ofMillis(300)
        private val READ_TIMEOUT: Duration = Duration.ofMillis(500)
        private val REFRESH_EVERY: Duration = Duration.ofSeconds(10)
        private val READ_WINDOW: Duration = Duration.ofMinutes(15)
        private val LAST_GOOD_FOR: Duration = Duration.ofMinutes(15)

        internal fun ofrepOptions(baseUrl: String): OfrepProviderOptions =
            OfrepProviderOptions.builder()
                .baseUrl(baseUrl)
                .connectTimeout(CONNECT_TIMEOUT)
                .requestTimeout(READ_TIMEOUT)
                .build()

        fun withOfrep(baseUrl: String, now: () -> Instant = { Instant.now() }): AppFlags =
            AppFlags(OfrepProvider.constructProvider(ofrepOptions(baseUrl)), now)
    }
}
