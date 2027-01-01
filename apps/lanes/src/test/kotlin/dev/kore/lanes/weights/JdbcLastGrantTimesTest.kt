package dev.kore.lanes.weights

import dev.kore.lanes.claims.ClaimsDatabase
import java.sql.Timestamp
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate

class JdbcLastGrantTimesTest {
    private fun grant(jdbc: JdbcTemplate, requestId: String, product: String, claimKey: String, at: Instant) {
        jdbc.update(
            """
            INSERT INTO claim_requests (request_id, leaf, sandbox, role, claim_key, product, recorded_at)
            VALUES (?, 1, 'sandbox-one', 'worker', ?, ?, ?)
            """,
            requestId,
            claimKey,
            product,
            Timestamp.from(at),
        )
    }

    @Test
    fun `reads the last grant of each product from the database after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        grant(jdbc, "request-alpha-early", "alpha", "c-1", Instant.parse("2026-12-30T10:00:00Z"))
        grant(jdbc, "request-alpha-late", "alpha", "c-2", Instant.parse("2026-12-30T11:00:00Z"))
        grant(jdbc, "request-beta", "beta", "c-3", Instant.parse("2026-12-30T09:00:00Z"))

        val afterRestart = JdbcLastGrantTimes(jdbc)

        assertThat(afterRestart.lastGrantAt("alpha")).isEqualTo(Instant.parse("2026-12-30T11:00:00Z"))
        assertThat(afterRestart.lastGrantAt("beta")).isEqualTo(Instant.parse("2026-12-30T09:00:00Z"))
    }

    @Test
    fun `returns null for a product that has no grant`() {
        val jdbc = ClaimsDatabase.migratedJdbc()

        assertThat(JdbcLastGrantTimes(jdbc).lastGrantAt("gamma")).isNull()
    }

    @Test
    fun `ignores a refused request when it reads the last grant`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        grant(jdbc, "request-granted", "alpha", "c-4", Instant.parse("2026-12-30T10:00:00Z"))
        jdbc.update(
            """
            INSERT INTO claim_requests (request_id, leaf, sandbox, role, refusal, product, recorded_at)
            VALUES ('request-refused', 2, 'sandbox-two', 'worker', 'leaf-already-claimed', 'alpha', ?)
            """,
            Timestamp.from(Instant.parse("2026-12-30T12:00:00Z")),
        )

        assertThat(JdbcLastGrantTimes(jdbc).lastGrantAt("alpha")).isEqualTo(Instant.parse("2026-12-30T10:00:00Z"))
    }

    @Test
    fun `reports no grant time while lanes-weights is off, even with a database set`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        grant(jdbc, "request-off", "alpha", "c-5", Instant.parse("2026-12-30T10:00:00Z"))

        val gated = FlagGatedLastGrantTimes({ false }, NoLastGrantTimes(), JdbcLastGrantTimes(jdbc))

        assertThat(gated.lastGrantAt("alpha")).isNull()
    }
}
