package dev.kore.bff.tiles

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.cockpit.RateDecision
import dev.kore.bff.cockpit.RateLimit
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SessionStoreSettings
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment

internal const val PROBE_LIMIT_FLAG = "undercurrent.tile-probe-rate-limit"
internal const val PROBE_LIMITED =
    "The probe tile write is limited per minute. Wait 60 seconds, then write again."
internal const val RETRY_AFTER_SECONDS = "60"
private const val PROBE_CREDENTIAL = "tile-probe-signed-out"

class ProbeWriteLimit(
    private val states: FlagStates,
    private val limit: RateLimit,
) {
    fun admit(): Boolean {
        if (PROBE_LIMIT_FLAG !in states.onNames()) return true
        return limit.admit(PROBE_CREDENTIAL) == RateDecision.Admitted
    }
}

@Configuration(proxyBeanMethods = false)
class ProbeWriteLimitConfiguration {
    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun probeWriteLimit(
        environment: Environment,
        hikariSettings: HikariConfig,
        states: FlagStates,
    ): ProbeWriteLimit {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "tile-probe-limit"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
            }
        return ProbeWriteLimit(states, RateLimit(pool))
    }
}
