package dev.kore.bff.flags

import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.contrib.providers.ofrep.OfrepProviderOptions
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class AppFlags(
    private val provider: FeatureProvider,
    private val now: () -> Instant = { Instant.now() },
) {
    private val answers = object : LinkedHashMap<Answer, Entry>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Answer, Entry>?): Boolean =
            size > MAX_ENTRIES
    }

    internal val entryCount: Int get() = synchronized(answers) { answers.size }

    fun isOn(flag: String, targetingKey: String): Boolean {
        val answer = Answer(flag, targetingKey)
        val entry = lookup(answer) ?: remember(answer, firstRead(answer))
        val current = now()
        entry.readAt = current
        return entry.valueAt(current)
    }

    fun refresh() {
        val current = now()
        for ((answer, entry) in snapshot()) {
            if (Duration.between(entry.readAt, current) >= READ_WINDOW) continue
            when (val outcome = evaluate(answer)) {
                is Outcome.Answered -> entry.good = Good(outcome.value, current)
                Outcome.KeepsLastGood -> Unit
                Outcome.Refused -> entry.good = null
            }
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

    private fun lookup(answer: Answer): Entry? = synchronized(answers) { answers[answer] }

    private fun remember(answer: Answer, fresh: Entry): Entry =
        synchronized(answers) { answers.getOrPut(answer) { fresh } }

    private fun snapshot(): List<Pair<Answer, Entry>> =
        synchronized(answers) { answers.map { it.key to it.value } }

    private fun firstRead(answer: Answer): Entry {
        val current = now()
        val good = (evaluate(answer) as? Outcome.Answered)?.let { Good(it.value, current) }
        return Entry(readAt = current, good = good)
    }

    private fun evaluate(answer: Answer): Outcome {
        val evaluation = provider.getBooleanEvaluation(
            answer.flag,
            OFF,
            ImmutableContext(answer.targetingKey),
        )
        val code = evaluation.errorCode ?: return Outcome.Answered(evaluation.value)
        return if (isTransient(code, evaluation.errorMessage)) Outcome.KeepsLastGood else Outcome.Refused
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

    private sealed interface Outcome {
        data class Answered(val value: Boolean) : Outcome
        data object KeepsLastGood : Outcome
        data object Refused : Outcome
    }

    companion object {
        private const val OFF = false
        private const val MAX_ENTRIES = 10_000
        private const val TRANSPORT_FAILURE = "general error for flag: "
        private val CONNECT_TIMEOUT: Duration = Duration.ofMillis(300)
        private val READ_TIMEOUT: Duration = Duration.ofMillis(500)
        private val REFRESH_EVERY: Duration = Duration.ofSeconds(10)
        private val READ_WINDOW: Duration = Duration.ofMinutes(15)
        private val LAST_GOOD_FOR: Duration = Duration.ofMinutes(15)
        private val UNAVAILABLE_STATUS = Regex("Unknown error while retrieving flag: .*, status code: (\\d+)")
        private val SERVER_ERRORS = 500..599

        private fun isTransient(code: ErrorCode, message: String?): Boolean {
            if (code != ErrorCode.GENERAL || message == null) return false
            if (message.startsWith(TRANSPORT_FAILURE)) return true
            val status = UNAVAILABLE_STATUS.matchEntire(message)?.groupValues?.get(1)?.toIntOrNull() ?: return false
            return status in SERVER_ERRORS
        }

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
