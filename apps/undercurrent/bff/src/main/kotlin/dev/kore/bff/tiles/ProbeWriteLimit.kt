package dev.kore.bff.tiles

import dev.kore.bff.flags.FlagStates
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Component

internal const val PROBE_LIMIT_FLAG = "undercurrent.tile-probe-rate-limit"
private const val PROBE_WRITES_PER_MINUTE = 60
private const val MINUTE_MILLIS = 60_000L

@Component
class ProbeWriteLimit internal constructor(
    private val states: FlagStates,
    private val clock: () -> Long,
) {
    @Autowired
    constructor(states: FlagStates) : this(states, System::currentTimeMillis)

    private val admittedAt = ArrayDeque<Long>()

    @Synchronized
    fun admit(): Boolean {
        if (PROBE_LIMIT_FLAG !in states.onNames()) return true
        val now = clock()
        while (admittedAt.isNotEmpty() && now - admittedAt.first() >= MINUTE_MILLIS) {
            admittedAt.removeFirst()
        }
        if (admittedAt.size >= PROBE_WRITES_PER_MINUTE) return false
        admittedAt.addLast(now)
        return true
    }
}
