package dev.kore.bff.spend

import java.math.BigDecimal
import java.math.MathContext
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

private val TOKENS_PER_MTOK = BigDecimal(1_000_000)
private val SIXTY = BigDecimal(60)
private val CONTEXT = MathContext.DECIMAL128

data class TokenCounts(
    val input: Long = 0,
    val cacheWrite5m: Long = 0,
    val cacheWrite1h: Long = 0,
    val cacheRead: Long = 0,
    val output: Long = 0,
)

const val PROMPT_STEP_TOKENS = 100_000L

data class UsageRecord(
    val at: Instant,
    val model: String,
    val tokens: TokenCounts,
    val promptTokens: Long = 0,
)

sealed interface SpendProjection {
    data class Measured(
        val spentToday: BigDecimal,
        val projectedToday: BigDecimal,
        val note: String,
    ) : SpendProjection

    data class NotMeasured(
        val models: Set<String>,
    ) : SpendProjection
}

object SpendRule {
    private const val DAY_END_NOTE = "The day ends at midnight UTC."

    fun project(
        usage: List<UsageRecord>,
        prices: Map<String, ModelRates>,
        now: Instant,
    ): SpendProjection {
        val startOfDay = now.truncatedTo(ChronoUnit.DAYS)
        val today = usage.filter { !it.at.isBefore(startOfDay) && !it.at.isAfter(now) }
        val unpriced = today.map { it.model }.filter { it !in prices }.toSet()
        if (unpriced.isNotEmpty()) return SpendProjection.NotMeasured(unpriced)

        val hourAgo = now.minus(Duration.ofHours(1))
        val spentToday = sumCost(today, prices)
        val lastHour = sumCost(today.filter { it.at.isAfter(hourAgo) }, prices)
        val minutesLeft = Duration.between(now, startOfDay.plus(Duration.ofDays(1))).toMinutes()
        val projected =
            spentToday.add(lastHour.multiply(BigDecimal(minutesLeft)).divide(SIXTY, CONTEXT))
        return SpendProjection.Measured(spentToday, projected, DAY_END_NOTE)
    }

    private fun sumCost(
        records: List<UsageRecord>,
        prices: Map<String, ModelRates>,
    ): BigDecimal =
        records.fold(BigDecimal.ZERO) { total, record ->
            total.add(costOf(record, prices.getValue(record.model)))
        }

    private fun costOf(
        record: UsageRecord,
        prices: ModelRates,
    ): BigDecimal {
        val tokens = record.tokens
        val rates = rateFor(record, prices)
        val perKind =
            listOf(
                BigDecimal(tokens.input) to rates.inputPerMTok,
                BigDecimal(tokens.cacheWrite5m) to rates.cacheWrite5mPerMTok,
                BigDecimal(tokens.cacheWrite1h) to rates.cacheWrite1hPerMTok,
                BigDecimal(tokens.cacheRead) to rates.cacheReadPerMTok,
                BigDecimal(tokens.output) to rates.outputPerMTok,
            )
        return perKind.fold(BigDecimal.ZERO) { total, (count, perMillion) ->
            total.add(count.multiply(perMillion).divide(TOKENS_PER_MTOK, CONTEXT))
        }
    }

    private fun rateFor(
        record: UsageRecord,
        prices: ModelRates,
    ): ModelRates =
        if (record.promptTokens > PROMPT_STEP_TOKENS) prices.overStep ?: prices else prices
}
