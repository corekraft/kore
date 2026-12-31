package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.PostgresAuditStore
import dev.kore.lanes.claims.ClaimsDatabase
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class WeightBoardDatabaseTest {
    @Test
    fun `keeps a weight and its audit entry together after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        assertThat(PostgresWeightStore(jdbc).entries().map { it.key }).containsExactly("key-1")
        assertThat(PostgresAuditStore(jdbc).entries().map { it.key }).containsExactly("key-1")
    }

    @Test
    fun `keeps no audit entry for a weight that failed to write`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failing = object : WeightStore by PostgresWeightStore(jdbc) {
            override fun append(entry: WeightEntry) {
                throw IllegalStateException("the weight write failed")
            }
        }
        val board = WeightBoard(failing, mock(OpenClaimCounter::class.java), auditOn(jdbc), DatabaseTransaction(jdbc))

        assertThatThrownBy { board.setWeight("key-1", "alpha", 3, "first", 0, "caller-a") }
            .hasMessage("the weight write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresWeightStore(jdbc).entries()).isEmpty()
    }

    @Test
    fun `answers a repeat of a key after a restart as repeated, with no second audit entry`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        val repeat = boardOn(jdbc).setWeight("key-1", "alpha", 3, "first", 0, "caller-a")

        assertThat(repeat).isEqualTo(SetWeightOutcome.Repeated)
        assertThat(PostgresAuditStore(jdbc).entries()).hasSize(1)
    }

    private fun boardOn(jdbc: org.springframework.jdbc.core.JdbcTemplate) =
        WeightBoard(
            PostgresWeightStore(jdbc),
            mock(OpenClaimCounter::class.java),
            auditOn(jdbc),
            DatabaseTransaction(jdbc),
        )

    private fun auditOn(jdbc: org.springframework.jdbc.core.JdbcTemplate) =
        AuditLog(PostgresAuditStore(jdbc), Clock.systemUTC())
}
