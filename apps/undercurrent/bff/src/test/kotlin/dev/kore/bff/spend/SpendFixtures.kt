package dev.kore.bff.spend

import java.time.Instant

internal val SPEND_NOW: Instant = Instant.parse("2026-12-23T12:00:00Z")

internal const val HAIKU = "claude-haiku-5-5"

internal const val UNPRICED = "claude-unpriced-9-9"

internal const val MILLION = 1_000_000L

internal fun haikuInput(
    at: String,
    inputTokens: Long,
): UsageRecord = UsageRecord(Instant.parse(at), HAIKU, TokenCounts(input = inputTokens))

internal data class ProjectionFixture(
    val name: String,
    val usage: List<UsageRecord>,
    val spentToday: String,
    val projectedToday: String,
)

internal val PROJECTION_FIXTURES: List<ProjectionFixture> =
    listOf(
        ProjectionFixture(
            name = "a day with one million input tokens earlier and one in the last hour",
            usage =
                listOf(
                    haikuInput("2026-12-23T02:00:00Z", MILLION),
                    haikuInput("2026-12-23T11:30:00Z", MILLION),
                ),
            spentToday = "0.20",
            projectedToday = "1.40",
        ),
    )
