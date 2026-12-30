package dev.kore.lanes.weights

import java.sql.Timestamp
import java.time.Instant
import org.springframework.jdbc.core.JdbcTemplate

const val LANES_WEIGHTS_FLAG = "lanes-weights"

interface LastGrantTimes {
    fun lastGrantAt(product: String): Instant?
}

class NoLastGrantTimes : LastGrantTimes {
    override fun lastGrantAt(product: String): Instant? = null
}

class JdbcLastGrantTimes(private val jdbc: JdbcTemplate) : LastGrantTimes {
    override fun lastGrantAt(product: String): Instant? =
        jdbc.queryForObject(LAST_GRANT_SQL, Timestamp::class.java, product)?.toInstant()

    private companion object {
        const val LAST_GRANT_SQL =
            """
            SELECT max(recorded_at)
            FROM claim_requests
            WHERE product = ? AND claim_key IS NOT NULL
            """
    }
}

class FlagGatedLastGrantTimes(
    private val flagOn: () -> Boolean,
    private val memory: LastGrantTimes,
    private val durable: LastGrantTimes?,
) : LastGrantTimes {
    override fun lastGrantAt(product: String): Instant? =
        if (durable != null && flagOn()) durable.lastGrantAt(product) else memory.lastGrantAt(product)
}
