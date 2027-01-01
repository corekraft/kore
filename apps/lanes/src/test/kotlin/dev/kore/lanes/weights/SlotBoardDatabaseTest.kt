package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditEntry
import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.audit.AuditStore
import dev.kore.lanes.audit.PostgresAuditStore
import dev.kore.lanes.claims.ClaimsDatabase
import dev.kore.lanes.github.GitHubResult
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.jdbc.core.JdbcTemplate

class SlotBoardDatabaseTest {
    @Test
    fun `keeps the slot total, its key and its version after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        boardOn(jdbc).setSlots("key-1", 4, "owner sets four", 0, "caller-a")

        val afterRestart = boardOn(jdbc)

        assertThat(PostgresSlotStore(jdbc).entries().map { it.key }).containsExactly("key-1")
        assertThat(afterRestart.getSlots()).isEqualTo(
            GetSlotsOutcome.Done(SlotView(total = 4, usedByWorkers = 0, version = 1)),
        )
        assertThat(afterRestart.setSlots("key-1", 4, "owner sets four", 0, "caller-a"))
            .isEqualTo(SetSlotsOutcome.Repeated)
    }

    @Test
    fun `keeps no audit entry and no slot change when the slot write fails`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failing = object : SlotStore by PostgresSlotStore(jdbc) {
            override fun append(entry: SlotEntry) {
                throw IllegalStateException("the slot write failed")
            }
        }

        assertThatThrownBy { boardOn(jdbc, store = failing).setSlots("key-1", 4, "owner sets four", 0, "caller-a") }
            .hasMessage("the slot write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresSlotStore(jdbc).entries()).isEmpty()
    }

    @Test
    fun `keeps no slot change when its audit entry fails to write`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val failingAudit = object : AuditStore by PostgresAuditStore(jdbc) {
            override fun append(entry: AuditEntry) {
                throw IllegalStateException("the audit write failed")
            }
        }

        assertThatThrownBy {
            boardOn(jdbc, audit = AuditLog(failingAudit, Clock.systemUTC()))
                .setSlots("key-1", 4, "owner sets four", 0, "caller-a")
        }.hasMessage("the audit write failed")

        assertThat(PostgresAuditStore(jdbc).entries()).isEmpty()
        assertThat(PostgresSlotStore(jdbc).entries()).isEmpty()
    }

    private fun boardOn(
        jdbc: JdbcTemplate,
        store: SlotStore = PostgresSlotStore(jdbc),
        audit: AuditLog = AuditLog(PostgresAuditStore(jdbc), Clock.systemUTC()),
    ): SlotBoard {
        val claims = mock(OpenClaimCounter::class.java)
        given(claims.openWorkerClaimCount()).willReturn(GitHubResult.Done(0))
        return SlotBoard(store, claims, audit, DatabaseTransaction(jdbc))
    }
}
