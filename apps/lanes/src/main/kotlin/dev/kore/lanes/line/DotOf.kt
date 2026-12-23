package dev.kore.lanes.line

fun dotOf(spendCents: Long?, ageMinutes: Int?, normalAgeMinutes: Int?, maxSpendCents: Long): Dot =
    Dot(size = sizeOf(spendCents, maxSpendCents), band = bandOf(ageMinutes, normalAgeMinutes))

private fun sizeOf(spendCents: Long?, maxSpendCents: Long): Size =
    when {
        spendCents == null || spendCents == 0L || maxSpendCents == 0L -> Size.SMALL
        spendCents * 2 <= maxSpendCents -> Size.MEDIUM
        else -> Size.LARGE
    }

private fun bandOf(ageMinutes: Int?, normalAgeMinutes: Int?): Band =
    when {
        ageMinutes == null || normalAgeMinutes == null -> Band.UNKNOWN
        ageMinutes <= normalAgeMinutes -> Band.NORMAL
        ageMinutes <= 2 * normalAgeMinutes -> Band.LATE
        else -> Band.OLD
    }
