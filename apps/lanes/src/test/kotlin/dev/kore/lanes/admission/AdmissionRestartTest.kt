package dev.kore.lanes.admission

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatCode
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessResourceFailureException

class AdmissionRestartTest {
    private val store = FakeAdmissionStore()

    private fun ledger() = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = store)

    @Test
    fun `starts the service when its admission store fails to load`() {
        store.refuseNextLoad = true

        assertThatCode { ledger() }.doesNotThrowAnyException()
    }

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
    fun `leaves a waiter waiting when its running save fails, and saves it running on the next call`() {
        ledger().admit("held", 1, "lanes", 2000, 1024)
        ledger().admit("waiter", 1, "lanes", 1000, 1024)
        val live = ledger()
        store.refuseNextRunningSave = true

        assertThatThrownBy { live.release("held", 1) }
            .hasMessageContaining("refused the running state of `waiter`")
        assertThat(store.stateOf("waiter")).isEqualTo(AdmissionState.WAITING)

        assertThat(live.get("waiter")).isEqualTo(Admission.Start)
        assertThat(store.stateOf("waiter")).isEqualTo(AdmissionState.RUNNING)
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

    @Test
    fun `leaves no new waiting sandbox when another waiter fails to start during its admit`() {
        val live = ledger()
        live.admit("held", 1, "lanes", 2000, 1024)
        live.admit("old", 1, "lanes", 1000, 1024)
        store.refuseNextRunningSave = true
        assertThatThrownBy { live.release("held", 1) }
            .hasMessageContaining("refused the running state of `old`")
        store.refuseNextRunningSave = true

        assertThatThrownBy { live.admit("new", 1, "lanes", 1000, 1024) }
            .hasMessageContaining("refused the running state of `old`")

        assertThat(live.get("new")).isNull()
        assertThat(store.load().singleOrNull { it.sandboxId == "new" }?.state)
            .isNotIn(AdmissionState.WAITING, AdmissionState.RUNNING)
        live.release("old", 1)
        assertThat(live.get("new")).isNull()
    }

    @Test
    fun `restores the released row of a sandbox when its new attempt fails to start`() {
        val live = ledger()
        live.admit("done", 1, "lanes", 1000, 1024)
        live.release("done", 1)
        store.refuseNextRunningSave = true

        assertThatThrownBy { live.admit("done", 2, "lanes", 1000, 1024) }
            .hasMessageContaining("refused the running state of `done`")

        assertThat(live.get("done")).isNull()
        val row = store.load().single { it.sandboxId == "done" }
        assertThat(row.state).isEqualTo(AdmissionState.RELEASED)
        assertThat(row.attempt).isEqualTo(1)
        assertThatThrownBy { live.admit("done", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
        assertThat(live.admit("done", 2, "lanes", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `starts the same attempt after a restart when the first admit of a new id failed`() {
        val live = ledger()
        store.refuseNextRunningSave = true

        assertThatThrownBy { live.admit("new", 1, "lanes", 1000, 1024) }
            .hasMessageContaining("refused the running state of `new`")

        assertThat(ledger().admit("new", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `keeps no waiter of a new id in memory when its rollback delete also fails`() {
        val live = ledger()
        store.refuseNextRunningSave = true
        store.refuseNextDelete = true

        assertThatThrownBy { live.admit("new", 1, "lanes", 1000, 1024) }
            .hasMessageContaining("refused the running state of `new`")

        assertThat(live.get("new")).isNull()
        assertThat(live.admit("filler", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
        assertThat(store.load().none { it.sandboxId == "new" }).isTrue()

        val restarted = ledger()

        assertThat(restarted.get("new")).isNull()
        assertThat(restarted.admit("late", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `keeps no waiter of a released id in memory when its rollback save also fails`() {
        val live = ledger()
        live.admit("done", 1, "lanes", 1000, 1024)
        live.release("done", 1)
        store.refuseNextRunningSave = true
        store.refuseNextReleasedSave = true

        assertThatThrownBy { live.admit("done", 2, "lanes", 1000, 1024) }
            .hasMessageContaining("refused the running state of `done`")

        assertThat(live.get("done")).isNull()
        assertThat(live.admit("filler", 1, "lanes", 2000, 1024)).isEqualTo(Admission.Start)
        assertThat(store.load().single { it.sandboxId == "done" }.state).isEqualTo(AdmissionState.RELEASED)

        val restarted = ledger()

        assertThat(restarted.get("done")).isNull()
        assertThat(restarted.admit("late", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    private class FakeAdmissionStore : AdmissionStore {
        private val rows = LinkedHashMap<String, StoredAdmission>()
        var refuseNextRunningSave = false
        var refuseNextReleasedSave = false
        var refuseNextDelete = false
        var refuseNextLoad = false

        fun stateOf(sandboxId: String): AdmissionState? = rows[sandboxId]?.state

        override fun load(): List<StoredAdmission> {
            if (refuseNextLoad) {
                refuseNextLoad = false
                throw DataAccessResourceFailureException("The database that holds the admissions is down.")
            }
            return rows.values.toList()
        }

        override fun save(admission: StoredAdmission) {
            if (refuseNextRunningSave && admission.state == AdmissionState.RUNNING) {
                refuseNextRunningSave = false
                error("The store refused the running state of `${admission.sandboxId}`.")
            }
            if (refuseNextReleasedSave && admission.state == AdmissionState.RELEASED) {
                refuseNextReleasedSave = false
                error("The store refused the released state of `${admission.sandboxId}`.")
            }
            rows[admission.sandboxId] = admission
        }

        override fun delete(sandboxId: String) {
            if (refuseNextDelete) {
                refuseNextDelete = false
                error("The store refused the delete of `$sandboxId`.")
            }
            rows.remove(sandboxId)
        }
    }
}
