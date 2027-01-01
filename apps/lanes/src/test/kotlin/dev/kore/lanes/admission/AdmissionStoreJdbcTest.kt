package dev.kore.lanes.admission

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class AdmissionStoreJdbcTest {
    @Test
    fun `counts a sandbox held in PostgreSQL against the node after a restart of Lanes`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))
            .admit("held", 1, "lanes", 2000, 1024)

        val restarted = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))

        assertThat(restarted.admit("late", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `refuses a late put of a sandbox released before a restart of Lanes, read from PostgreSQL`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))
            .admit("done", 1, "lanes", 1000, 1024)
        AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))
            .release("done", 1)

        val restarted = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))

        assertThatThrownBy { restarted.admit("done", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
    }

    @Test
    fun `keeps a released row in PostgreSQL 31 days after the release`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcAdmissionStore(jdbc)
        val ledger = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store)
        ledger.admit("done", 1, "lanes", 1000, 1024)
        ledger.release("done", 1)
        jdbc.update("UPDATE admissions SET released_at = now() - interval '31 days' WHERE sandbox_id = ?", "done")

        val restarted = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = JdbcAdmissionStore(jdbc))
        restarted.admit("other", 1, "lanes", 1000, 1024)

        assertThatThrownBy { restarted.admit("done", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
        assertThat(jdbc.queryForObject("SELECT count(*) FROM admissions WHERE sandbox_id = ?", Long::class.java, "done"))
            .isEqualTo(1)
    }

    @Test
    fun `keeps the shape and the order of a waiting sandbox in PostgreSQL`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcAdmissionStore(jdbc)
        val ledger = AdmissionLedger(nodeCpuMillis = 1000, nodeMemoryMiB = 21280, store = store)
        ledger.admit("first", 1, "lanes", 1000, 1024)
        ledger.admit("waiting", 3, "kore", 1000, 2048, "routes", listOf("db", "cache"))

        assertThat(store.load().single { it.sandboxId == "waiting" }).isEqualTo(
            StoredAdmission(
                sandboxId = "waiting",
                attempt = 3,
                refusedAttempt = null,
                state = AdmissionState.WAITING,
                order = 2,
                shape = AdmissionShape("kore", 1000, 2048, "routes", listOf("cache", "db")),
            ),
        )
    }

    @Test
    fun `forgets a sandbox whose row is deleted, so a restart admits its first attempt again, read from PostgreSQL`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcAdmissionStore(jdbc)
        store.save(
            StoredAdmission(
                sandboxId = "new",
                attempt = 1,
                refusedAttempt = null,
                state = AdmissionState.WAITING,
                order = 1,
                shape = AdmissionShape("lanes", 1000, 1024, "", emptyList()),
            ),
        )

        store.delete("new")

        assertThat(store.load()).isEmpty()
        val restarted = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store)

        assertThat(restarted.admit("new", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `deletes nothing and fails nothing when the row of a sandbox is already gone`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = JdbcAdmissionStore(jdbc)

        store.delete("never-saved")

        assertThat(store.load()).isEmpty()
    }
}
