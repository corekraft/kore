package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.weights.InMemoryWeightStore
import dev.kore.lanes.weights.WeightEntry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AdmissionsConfigurationTest {
    private val store = InMemoryWeightStore().apply { append(WeightEntry("heavy", 1, "test")) }

    private fun startedAfterRelease(flagOn: Boolean): String {
        val flags: FlagSource = { flag -> if (flagOn) flag == "lanes-weights" else false }
        val ledger = AdmissionsConfiguration().admissionLedger(
            1000,
            1024,
            store,
            flags,
            java.util.Optional.empty(),
        )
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
}
