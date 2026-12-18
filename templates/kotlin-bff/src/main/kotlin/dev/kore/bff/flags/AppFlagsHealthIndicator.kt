package dev.kore.bff.flags

import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.health.contributor.Health
import org.springframework.boot.health.contributor.HealthIndicator
import org.springframework.context.annotation.Profile
import org.springframework.stereotype.Component

@Component("appFlags")
@Profile(AppFlagsHealthIndicator.HEALTH_VIEW_PROFILE)
class AppFlagsHealthIndicator(
    private val wrapper: ObjectProvider<AppFlags>,
    meters: MeterRegistry,
) : HealthIndicator {
    init {
        Gauge.builder(FAILURES_GAUGE) { state()?.failuresInARow ?: 0 }.register(meters)
        Gauge.builder(BREAKER_GAUGE) { if (state()?.breakerOpen == true) 1 else 0 }.register(meters)
        Gauge.builder(ENTRIES_GAUGE) { state()?.entries ?: 0 }.register(meters)
    }

    override fun health(): Health {
        val state = state() ?: return Health.up().build()
        return Health.up()
            .withDetail("last_good_at", state.lastGoodAt?.toString() ?: NEVER)
            .withDetail("failures_in_a_row", state.failuresInARow)
            .withDetail("breaker_open", state.breakerOpen)
            .withDetail("entries", state.entries)
            .build()
    }

    private fun state(): AppFlagsHealth? = wrapper.getIfAvailable()?.health()

    companion object {
        const val HEALTH_VIEW_PROFILE = "health-view"
        private const val FAILURES_GAUGE = "app.flags.failures_in_a_row"
        const val BREAKER_GAUGE = "app.flags.breaker_open"
        const val ENTRIES_GAUGE = "app.flags.entries"
        const val NEVER = "never"
    }
}
