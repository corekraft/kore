package dev.kore.bff.spend

import java.math.BigDecimal

data class ModelRates(
    val inputPerMTok: BigDecimal,
    val cacheWrite5mPerMTok: BigDecimal,
    val cacheWrite1hPerMTok: BigDecimal,
    val cacheReadPerMTok: BigDecimal,
    val outputPerMTok: BigDecimal,
    val overStep: ModelRates? = null,
)

object PinnedPrices {
    const val AS_OF = "2026-12-21"

    const val SOURCE = "tools/harness/src/flow/writer-prices.ts"

    val table: Map<String, ModelRates> =
        mapOf(
            "claude-fable-5-2" to
                rates("8", "10", "16", "0.2", "40"),
            "claude-opus-5-5" to
                rates("4", "5", "8", "0.2", "20"),
            "claude-sonnet-5-6" to
                rates("2", "2.5", "4", "0.1", "10"),
            "claude-sonnet-5-5" to
                rates("2", "2.5", "4", "0.1", "10"),
            "claude-haiku-5-5" to
                rates("0.1", "0.125", "0.2", "0.01", "0.5").copy(
                    overStep = rates("0.5", "0.625", "1", "0.05", "2.5"),
                ),
        )

    private fun rates(
        input: String,
        cacheWrite5m: String,
        cacheWrite1h: String,
        cacheRead: String,
        output: String,
    ): ModelRates =
        ModelRates(
            inputPerMTok = BigDecimal(input),
            cacheWrite5mPerMTok = BigDecimal(cacheWrite5m),
            cacheWrite1hPerMTok = BigDecimal(cacheWrite1h),
            cacheReadPerMTok = BigDecimal(cacheRead),
            outputPerMTok = BigDecimal(output),
        )
}
