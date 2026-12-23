package dev.kore.lanes.push

fun sampleSubject(spendCents: Long? = null, currency: String? = null) =
    LaneSubject(
        product = "undercurrent",
        observedAt = "2026-12-23T06:00:00Z",
        stations = LaneStations(received = 1, grilling = 0, specced = 0, delivering = 2, live = 4),
        requests =
            listOf(
                LaneRequest(
                    key = "undercurrent-12",
                    title = "Show the age of the full run",
                    link = "https://github.com/corekraft/kore/issues/8291",
                    station = "delivering",
                    spendCents = spendCents,
                    currency = currency,
                    band = "normal",
                    sign = "ok",
                ),
            ),
    )
