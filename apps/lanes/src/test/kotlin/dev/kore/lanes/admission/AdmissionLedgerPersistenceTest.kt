package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class AdmissionLedgerPersistenceTest {
    private val flagOn: FlagSource = { flag -> flag == "lanes-weights" }
    private val flagOff: FlagSource = { flag -> flag != "lanes-weights" }

    private fun storeOn(): AdmissionStore = AdmissionStore(AdmissionsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `with no database, the application starts as it does today`() {
        val ledger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = null, flags = flagOff)

        val result = ledger.admit("sbx-1", 1, "lanes", 1000, 1024)

        assertThat(result).isEqualTo(Admission.Start)
    }

    @Test
    fun `after restart, the ledger refuses a late put of a released attempt`() {
        val store = storeOn()
        val firstLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        firstLedger.admit("sbx-1", 1, "lanes", 1000, 1024)
        firstLedger.release("sbx-1", 1)

        val secondLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        assertThatThrownBy { secondLedger.admit("sbx-1", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("attempt 1")
    }

    @Test
    fun `after restart, admits the same put that was held before restart`() {
        val store = storeOn()
        val firstLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        firstLedger.admit("sbx-1", 1, "lanes", 1000, 1024)
        firstLedger.admit("sbx-2", 1, "lanes", 1000, 1024)

        firstLedger.release("sbx-1", 1)
        firstLedger.release("sbx-2", 1)

        val secondLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        val result = secondLedger.admit("sbx-3", 1, "lanes", 2000, 1024)
        assertThat(result).isEqualTo(Admission.Start)
    }

    @Test
    fun `after restart, held sandboxes fill the node and a new sandbox gets wait`() {
        val store = storeOn()
        val firstLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        firstLedger.admit("sbx-1", 1, "lanes", 8000, 1024)
        firstLedger.admit("sbx-2", 1, "lanes", 8000, 1024)

        val secondLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        val result = secondLedger.admit("sbx-3", 1, "lanes", 2000, 1024)
        assertThat(result).isInstanceOf(Admission.Wait::class.java)
        assertThat((result as Admission.Wait).reason).isEqualTo(FullLimit.CPU)
    }

    @Test
    fun `admits a newer attempt of a previously released sandbox after restart`() {
        val store = storeOn()
        val firstLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        firstLedger.admit("sbx-1", 1, "lanes", 1000, 1024)
        firstLedger.release("sbx-1", 1)

        val secondLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        val result = secondLedger.admit("sbx-1", 2, "lanes", 1000, 1024)

        assertThat(result).isEqualTo(Admission.Start)
    }

    @Test
    fun `after restart, refuses a late put of the released attempt`() {
        val store = storeOn()
        val firstLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        firstLedger.admit("sbx-1", 1, "lanes", 1000, 1024)
        firstLedger.release("sbx-1", 1)

        val secondLedger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, store = store, flags = flagOn)

        assertThatThrownBy { secondLedger.admit("sbx-1", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
    }
}
