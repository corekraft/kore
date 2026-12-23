package dev.kore.agentruntime.flags

import com.google.common.collect.ImmutableList
import com.google.common.collect.ImmutableMap
import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.contrib.providers.ofrep.OfrepProviderOptions
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import dev.openfeature.sdk.exceptions.OpenFeatureError
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import org.slf4j.LoggerFactory

data class AppFlagsHealth(
    val lastGoodAt: Instant?,
    val failuresInARow: Int,
    val breakerOpen: Boolean,
    val entries: Int,
)

class AppFlags(
    private val provider: FeatureProvider,
    private val now: () -> Instant = { Instant.now() },
) : FlagSource {
    private val answers = ConcurrentHashMap<Answer, Entry>()
    private val readCount = AtomicLong()
    private val breaker = Breaker()
    private val lastGoodAt = AtomicReference<Instant?>(null)
    private val loggedCauses = ConcurrentHashMap<String, String>()

    internal val entryCount: Int get() = answers.size

    fun health(): AppFlagsHealth {
        val current = now()
        val breakerState = breaker.state(current)
        return AppFlagsHealth(
            lastGoodAt = lastGoodAt.get(),
            failuresInARow = breakerState.failuresInARow,
            breakerOpen = breakerState.open,
            entries = answers.size,
        )
    }

    override fun isOn(flag: String, subject: String): Boolean {
        val entry = answers.computeIfAbsent(Answer(flag, subject)) { firstRead(it) }
        entry.readOrder = readCount.incrementAndGet()
        evictOverCap()
        val current = now()
        entry.readAt = current
        return entry.valueAt(current)
    }

    fun refresh() {
        val current = now()
        for ((answer, entry) in answers) {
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
            { refreshOrLog() },
            REFRESH_EVERY.seconds,
            REFRESH_EVERY.seconds,
            TimeUnit.SECONDS,
        )
    }

    private fun refreshOrLog() {
        try {
            refresh()
        } catch (defect: RuntimeException) {
            log.error(
                "The refresh of the flags failed. The next refresh runs in {} seconds. " +
                    "A last good answer stays for 15 minutes, then the flag reads off. " +
                    "This is a defect of the service or of the OFREP provider: fix the cause in the stack below.",
                REFRESH_EVERY.seconds,
                defect,
            )
        }
    }

    private fun evictOverCap() {
        while (answers.size > MAX_ENTRIES) {
            val leastRecent = answers.entries.minByOrNull { it.value.readOrder } ?: return
            answers.remove(leastRecent.key)
        }
    }

    private fun firstRead(answer: Answer): Entry {
        val current = now()
        val good = (evaluate(answer) as? Outcome.Answered)?.let { Good(it.value, current) }
        return Entry(readAt = current, good = good)
    }

    private fun evaluate(answer: Answer): Outcome {
        if (!breaker.admits(now())) return Outcome.KeepsLastGood
        val outcome = call(answer)
        val current = now()
        breaker.record(outcome, current)
        if (outcome is Outcome.Answered) lastGoodAt.set(current)
        return outcome
    }

    private fun call(answer: Answer): Outcome {
        val evaluation = try {
            provider.getBooleanEvaluation(answer.flag, OFF, ImmutableContext(answer.targetingKey))
        } catch (unreadable: OpenFeatureError) {
            logOnce(answer.flag, causeOf(unreadable.errorCode, null))
            return Outcome.Refused
        }
        val code = evaluation.errorCode
        if (code == null) {
            loggedCauses.remove(answer.flag)
            return Outcome.Answered(evaluation.value)
        }
        logOnce(answer.flag, causeOf(code, evaluation.errorMessage))
        return if (isTransient(code, evaluation.errorMessage)) Outcome.KeepsLastGood else Outcome.Refused
    }

    private fun logOnce(flag: String, cause: String) {
        if (loggedCauses.put(flag, cause) != cause) log.warn("No answer for the flag {}. {}", flag, cause)
    }

    private fun Entry.valueAt(current: Instant): Boolean {
        val kept = good ?: return OFF
        return if (Duration.between(kept.at, current) < LAST_GOOD_FOR) kept.value else OFF
    }

    private data class Answer(val flag: String, val targetingKey: String) {
        override fun toString(): String = "Answer(flag=$flag)"
    }

    private class Entry(
        @Volatile var readAt: Instant,
        @Volatile var good: Good?,
        @Volatile var readOrder: Long = 0L,
    )

    private data class Good(val value: Boolean, val at: Instant)

    private data class BreakerState(val failuresInARow: Int, val open: Boolean)

    private sealed interface Outcome {
        data class Answered(val value: Boolean) : Outcome
        data object KeepsLastGood : Outcome
        data object Refused : Outcome
    }

    private class Breaker {
        private var failuresInARow = 0
        private var openUntil: Instant? = null

        @Synchronized
        fun state(current: Instant): BreakerState =
            BreakerState(failuresInARow, openUntil?.let { current < it } ?: false)

        @Synchronized
        fun admits(current: Instant): Boolean {
            val until = openUntil ?: return true
            if (current < until) return false
            openUntil = current.plus(OPEN_FOR)
            return true
        }

        @Synchronized
        fun record(outcome: Outcome, current: Instant) {
            when (outcome) {
                is Outcome.Answered, Outcome.Refused -> {
                    failuresInARow = 0
                    openUntil = null
                }
                Outcome.KeepsLastGood -> {
                    failuresInARow++
                    if (failuresInARow >= FAILURES_TO_OPEN) openUntil = current.plus(OPEN_FOR)
                }
            }
        }
    }

    companion object {
        private val log = LoggerFactory.getLogger(AppFlags::class.java)
        private const val OFF = false
        private const val MAX_ENTRIES = 10_000
        private const val FAILURES_TO_OPEN = 3
        private val OPEN_FOR: Duration = Duration.ofSeconds(10)
        private const val KEY_REFUSED = "authentication/authorization error for flag: "
        private const val RATE_LIMITED = "Rate limit exceeded for flag: "
        private const val RATE_LIMIT_WAIT = "Rate limit exceeded. Please wait"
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

        private fun causeOf(code: ErrorCode, message: String?): String = when {
            message.orEmpty().let { it.startsWith(RATE_LIMITED) || RATE_LIMIT_WAIT in it } ->
                "Flagger limits the rate of the reads, so a read with no last good answer is off. " +
                    "The service asks again after the Retry-After time that Flagger gave. " +
                    "If this line comes back, raise the limit in front of Flagger."
            isTransient(code, message) ->
                "Flagger gives no answer, so a last good answer stays for 15 minutes and any other read is off. " +
                    "Check that Flagger runs at agent-runtime.flagger.base-url."
            message.orEmpty().startsWith(KEY_REFUSED) ->
                "Flagger refused the app key, so the flag reads off. " +
                    "Check the key in agent-runtime.flagger.key-file and the row of agent-runtime in the roles file of Flagger."
            code == ErrorCode.FLAG_NOT_FOUND ->
                "Flagger holds no flag of this name for this app, so the flag reads off. Declare the flag in Flagger."
            code == ErrorCode.PARSE_ERROR ->
                "The answer is not JSON, so the flag reads off. A 5xx error page of Flagger or of a proxy also gives this. " +
                    "Check that Flagger runs, and that agent-runtime.flagger.base-url is its address."
            code == ErrorCode.TYPE_MISMATCH ->
                "Flagger answered with a value that is not true or false, so the flag reads off. " +
                    "Declare the flag in Flagger as a flag of true and false."
            code == ErrorCode.INVALID_CONTEXT ->
                "Flagger refused the request of the read as not valid, so the flag reads off. " +
                    "Check that Flagger and the OFREP provider in build.gradle.kts use the same version of OFREP."
            else ->
                "Flagger gave an answer that the service cannot use, with the code $code, so the flag reads off. " +
                    "Check that agent-runtime.flagger.base-url is the address of Flagger, and read the log of Flagger."
        }

        internal fun ofrepOptions(baseUrl: String, apiKey: String): OfrepProviderOptions =
            OfrepProviderOptions.builder()
                .baseUrl(baseUrl)
                .headers(ImmutableMap.of("Authorization", ImmutableList.of("Bearer $apiKey")))
                .connectTimeout(CONNECT_TIMEOUT)
                .requestTimeout(READ_TIMEOUT)
                .build()

        fun withOfrep(baseUrl: String, apiKey: String, now: () -> Instant = { Instant.now() }): AppFlags =
            AppFlags(OfrepProvider.constructProvider(ofrepOptions(baseUrl, apiKey)), now)
    }
}
