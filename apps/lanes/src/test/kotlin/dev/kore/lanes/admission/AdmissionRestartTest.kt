package dev.kore.lanes.admission

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class AdmissionRestartTest {
    private val store = FakeAdmissionStore()

    private fun ledger() = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store)

    @Test
    fun `counts a sandbox admitted before a restart against the cpu of the node`() {
        assertThat(ledger().admit("held", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)

        val restarted = ledger()

        assertThat(restarted.admit("late", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
        assertThat(restarted.get("held")).isEqualTo(Admission.Start)
    }

    @Test
    fun `counts no sandbox that was released before a restart`() {
        ledger().admit("gone", 1, "lanes", 2000, 1024)
        ledger().release("gone", 1)

        assertThat(ledger().admit("next", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `starts a waiter admitted before a restart, oldest first, after the held sandbox is released`() {
        ledger().admit("held", 1, "lanes", 2000, 1024)
        ledger().admit("oldest", 1, "lanes", 2000, 1024)
        ledger().admit("newer", 1, "lanes", 1000, 1024)

        val restarted = ledger()
        restarted.release("held", 1)

        assertThat(restarted.get("oldest")).isEqualTo(Admission.Start)
        assertThat(restarted.get("newer")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `refuses a late put of a sandbox released before a restart`() {
        ledger().admit("a", 1, "lanes", 1000, 1024)
        ledger().release("a", 1)

        assertThatThrownBy { ledger().admit("a", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
    }

    @Test
    fun `refuses an older attempt of a sandbox held before a restart`() {
        ledger().admit("a", 2, "lanes", 1000, 1024)

        assertThatThrownBy { ledger().admit("a", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 2")
    }

    @Test
    fun `names the held attempt in a shape conflict after a restart`() {
        ledger().admit("a", 1, "lanes", 1000, 1024)

        assertThatThrownBy { ledger().admit("a", 2, "kore", 1000, 1024) }
            .isInstanceOf(ShapeConflict::class.java)
            .hasMessageContaining("release(\"a\", 1)")
            .hasMessageContaining("above 2")
    }

    private class FakeAdmissionStore : AdmissionStore {
        private val rows = LinkedHashMap<String, StoredAdmission>()

        override fun load(): List<StoredAdmission> = rows.values.toList()

        override fun save(admission: StoredAdmission) {
            rows[admission.sandboxId] = admission
        }

        override fun forget(sandboxId: String) {
            rows.remove(sandboxId)
        }
    }
}
