package dev.kore.lanes.admission

import dev.kore.lanes.weights.InMemoryWeightStore
import dev.kore.lanes.weights.WeightEntry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AdmissionsConfigurationTest {
    private val store = InMemoryWeightStore().apply { append(WeightEntry("heavy", 1, "test")) }

    private class FakeAdmissionStore : AdmissionStore {
        private val rows = LinkedHashMap<String, StoredAdmission>()

        override fun load(): List<StoredAdmission> = rows.values.toList()

        override fun save(admission: StoredAdmission) {
            rows[admission.sandboxId] = admission
        }

        override fun delete(sandboxId: String) {
            rows.remove(sandboxId)
        }
    }

    private fun startedAfterRelease(flagOn: Boolean): String {
        val ledger = AdmissionsConfiguration().admissionLedger(1000, 1024, store, { flagOn }, AdmissionStore.InMemory)
        ledger.admit("running", 1, "light", 1000, 1024)
        ledger.admit("oldest", 1, "light", 1000, 1024)
        ledger.admit("weighted", 1, "heavy", 1000, 1024)
        ledger.release("running", 1)
        return listOf("oldest", "weighted").single { ledger.get(it) == Admission.Start }
    }

    @Test
    fun `orders the waiters by the stored weights while the flag is on`() {
        assertThat(startedAfterRelease(flagOn = true)).isEqualTo("weighted")
    }

    @Test
    fun `starts the oldest waiter while the flag is off`() {
        assertThat(startedAfterRelease(flagOn = false)).isEqualTo("oldest")
    }

    @Test
    fun `keeps the held sandboxes when the flag goes on after the start and Lanes restarts`() {
        val admissions = FakeAdmissionStore()
        var flagOn = false
        val first = AdmissionsConfiguration().admissionLedger(2000, 21280, store, { flagOn }, admissions)
        assertThat(first.admit("held", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)

        flagOn = true
        val restarted = AdmissionsConfiguration().admissionLedger(2000, 21280, store, { flagOn }, admissions)

        assertThat(restarted.get("held")).isEqualTo(Admission.Start)
        assertThat(restarted.admit("late", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }
}
