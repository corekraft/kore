package dev.kore.lanes.admission

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class AdmissionForgetTest {
    private val start = Instant.parse("2027-01-01T00:00:00Z")
    private val clock = MovingClock(start)
    private val store = FakeForgetStore()

    private fun ledger() = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store, clock = clock)

    private fun AdmissionLedger.releasedSandbox(id: String) {
        admit(id, 1, "lanes", 2000, 1024)
        release(id, 1)
    }

    @Test
    fun `refuses a late put of a sandbox released 29 days earlier`() {
        ledger().releasedSandbox("late")
        clock.moveTo(start.plus(Duration.ofDays(29)))

        assertThatThrownBy { ledger().admit("late", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
    }

    @Test
    fun `accepts a put of a sandbox released 31 days earlier as a new id`() {
        ledger().releasedSandbox("late")
        clock.moveTo(start.plus(Duration.ofDays(31)))

        assertThat(ledger().admit("late", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `counts a running sandbox admitted 40 days earlier against the node`() {
        ledger().admit("held", 1, "lanes", 2000, 1024)
        clock.moveTo(start.plus(Duration.ofDays(40)))

        assertThat(ledger().admit("other", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
        assertThat(store.load().map { it.sandboxId }).contains("held")
    }

    @Test
    fun `forgets a released sandbox after a restart once 31 days have passed`() {
        ledger().releasedSandbox("late")
        clock.moveTo(start.plus(Duration.ofDays(29)))
        assertThatThrownBy { ledger().admit("late", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)

        clock.moveTo(start.plus(Duration.ofDays(31)))

        assertThat(ledger().admit("late", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `deletes a forgotten sandbox from the store`() {
        ledger().releasedSandbox("late")
        clock.moveTo(start.plus(Duration.ofDays(31)))

        ledger().admit("other", 1, "lanes", 1000, 1024)

        assertThat(store.load().map { it.sandboxId }).doesNotContain("late")
    }

    private class MovingClock(private var now: Instant) : Clock() {
        fun moveTo(instant: Instant) {
            now = instant
        }

        override fun getZone(): ZoneId = ZoneId.of("UTC")

        override fun withZone(zone: ZoneId): Clock = this

        override fun instant(): Instant = now
    }

    private class FakeForgetStore : AdmissionStore {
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
