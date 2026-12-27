package dev.kore.bff.lookfirst

import java.math.BigDecimal

internal val QUIET = LookFirstFacts()

internal data class LookFirstFixture(
    val check: LookFirstCheck,
    val facts: LookFirstFacts,
)

internal val LOOK_FIRST_FIXTURES: List<LookFirstFixture> =
    listOf(
        LookFirstFixture(LookFirstCheck.PROD_OUTAGE, QUIET.copy(prodOutage = true)),
        LookFirstFixture(LookFirstCheck.RED_MAIN, QUIET.copy(redMain = true)),
        LookFirstFixture(
            LookFirstCheck.SPEND_PAST_LINE,
            QUIET.copy(spendProjection = BigDecimal("120.00"), spendLine = BigDecimal("100.00")),
        ),
        LookFirstFixture(
            LookFirstCheck.BLOCKED_OR_SILENT_AGENT,
            QUIET.copy(blockedOrSilentAgent = true),
        ),
        LookFirstFixture(LookFirstCheck.OVERDUE_PROOF, QUIET.copy(overdueProof = true)),
        LookFirstFixture(LookFirstCheck.NONPROD_OUTAGE, QUIET.copy(nonprodOutage = true)),
        LookFirstFixture(LookFirstCheck.STALE_SOURCE, QUIET.copy(staleSource = true)),
    )
