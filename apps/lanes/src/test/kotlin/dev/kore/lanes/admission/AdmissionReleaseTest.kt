package dev.kore.lanes.admission

import java.time.Duration
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessResourceFailureException

class AdmissionReleaseTest {
    private val store = RetainingAdmissionStore()

    private fun ledger() = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store)

    private fun AdmissionLedger.releasedSandbox(id: String) {
        admit(id, 1, "lanes", 2000, 1024)
        release(id, 1)
    }

    @Test
    fun `refuses a late old attempt 31 days after the release and keeps the newer release`() {
        ledger().releasedSandbox("late")
        store.ageReleasedBy(Duration.ofDays(31))

        assertThatThrownBy { ledger().admit("late", 1, "lanes", 2000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
        assertThat(ledger().admit("late", 2, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
        ledger().release("late", 2)

        assertThatThrownBy { ledger().admit("late", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 2")
        val row = store.load().single { it.sandboxId == "late" }
        assertThat(row.attempt).isEqualTo(2)
        assertThat(row.state).isEqualTo(AdmissionState.RELEASED)
    }

    @Test
    fun `keeps a released row in the store 31 days after the release`() {
        ledger().releasedSandbox("released")
        store.ageReleasedBy(Duration.ofDays(31))

        ledger().admit("other", 1, "lanes", 1000, 1024)

        assertThat(store.load().map { it.sandboxId }).contains("released")
    }

    @Test
    fun `counts a running sandbox against the node without a time limit`() {
        ledger().admit("held", 1, "lanes", 2000, 1024)
        store.ageReleasedBy(Duration.ofDays(40))

        assertThat(ledger().admit("other", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
        assertThat(store.load().map { it.sandboxId }).contains("held")
    }

    @Test
    fun `leaves no waiting sandbox when the store fails an admit`() {
        val live = ledger()
        store.failNextSave = true

        assertThatThrownBy { live.admit("s", 1, "lanes", 1000, 1024) }
            .isInstanceOf(DataAccessResourceFailureException::class.java)

        assertThat(live.get("s")).isNull()
    }

    @Test
    fun `keeps a running sandbox against the node when the store fails a release`() {
        val live = ledger()
        assertThat(live.admit("held", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
        store.failNextSave = true

        assertThatThrownBy { live.release("held", 1) }
            .isInstanceOf(DataAccessResourceFailureException::class.java)

        assertThat(live.get("held")).isEqualTo(Admission.Start)
        assertThat(live.admit("other", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    private class RetainingAdmissionStore : AdmissionStore {
        private val rows = LinkedHashMap<String, StoredAdmission>()
        var failNextSave = false

        fun ageReleasedBy(by: Duration) {
            val cutoff = Instant.now().minus(by)
            rows.replaceAll { _, row ->
                if (row.releasedAt == null) row else row.copy(releasedAt = cutoff)
            }
        }

        override fun load(): List<StoredAdmission> = rows.values.toList()

        override fun delete(sandboxId: String) {
            rows.remove(sandboxId)
        }

        override fun save(admission: StoredAdmission) {
            if (failNextSave) {
                failNextSave = false
                throw DataAccessResourceFailureException("The database is down.")
            }
            rows[admission.sandboxId] = admission
        }
    }
}
