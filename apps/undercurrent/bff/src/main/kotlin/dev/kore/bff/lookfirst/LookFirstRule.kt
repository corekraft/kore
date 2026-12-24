package dev.kore.bff.lookfirst

import java.math.BigDecimal

enum class LookFirstCheck(val wire: String) {
    PROD_OUTAGE("prod-outage"),
    RED_MAIN("red-main"),
    SPEND_PAST_LINE("spend-past-line"),
    BLOCKED_OR_SILENT_AGENT("blocked-or-silent-agent"),
    OVERDUE_PROOF("overdue-proof"),
    NONPROD_OUTAGE("nonprod-outage"),
    STALE_SOURCE("stale-source"),
}

data class LookFirstFacts(
    val prodOutage: Boolean = false,
    val redMain: Boolean = false,
    val spendProjection: BigDecimal = BigDecimal.ZERO,
    val spendLine: BigDecimal? = null,
    val blockedOrSilentAgent: Boolean = false,
    val overdueProof: Boolean = false,
    val nonprodOutage: Boolean = false,
    val staleSource: Boolean = false,
)

object LookFirstRule {
    fun of(facts: LookFirstFacts): List<LookFirstCheck> =
        LookFirstCheck.entries.filter { isFailing(it, facts) }

    private fun isFailing(
        check: LookFirstCheck,
        facts: LookFirstFacts,
    ): Boolean =
        when (check) {
            LookFirstCheck.PROD_OUTAGE -> facts.prodOutage
            LookFirstCheck.RED_MAIN -> facts.redMain
            LookFirstCheck.SPEND_PAST_LINE -> isPastLine(facts)
            LookFirstCheck.BLOCKED_OR_SILENT_AGENT -> facts.blockedOrSilentAgent
            LookFirstCheck.OVERDUE_PROOF -> facts.overdueProof
            LookFirstCheck.NONPROD_OUTAGE -> facts.nonprodOutage
            LookFirstCheck.STALE_SOURCE -> facts.staleSource
        }

    private fun isPastLine(facts: LookFirstFacts): Boolean {
        val line = facts.spendLine ?: return false
        return facts.spendProjection > line
    }
}
