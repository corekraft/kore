package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AdmissionStoreTest {
    private val flagOn: FlagSource = { flag -> flag == "lanes-weights" }

    private fun storeOn(): AdmissionStore = AdmissionStore(AdmissionsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `stores complete admission data for a sandbox`() {
        val store = storeOn()

        store.upsert(
            "sbx-1",
            latestAttempt = 1,
            refusedAttempt = null,
            product = "lanes",
            cpuMillis = 1000,
            memoryMiB = 1024,
            lane = "routes",
            services = listOf("db"),
            state = "running",
            queueOrder = 0,
        )

        val list = store.listByState("running")
        assertThat(list).hasSize(1)
        val admission = list.first()
        assertThat(admission.sandboxId).isEqualTo("sbx-1")
        assertThat(admission.latestAttempt).isEqualTo(1)
        assertThat(admission.product).isEqualTo("lanes")
        assertThat(admission.cpuMillis).isEqualTo(1000)
        assertThat(admission.memoryMiB).isEqualTo(1024)
        assertThat(admission.state).isEqualTo("running")
    }

    @Test
    fun `lists admissions by state`() {
        val store = storeOn()

        store.upsert("sbx-1", 1, null, "lanes", 1000, 1024, "routes", emptyList(), "running", 0)
        store.upsert("sbx-2", 1, null, "lanes", 1000, 1024, "routes", emptyList(), "waiting", 1)

        val running = store.listByState("running")
        val waiting = store.listByState("waiting")

        assertThat(running).hasSize(1)
        assertThat(running.first().sandboxId).isEqualTo("sbx-1")
        assertThat(waiting).hasSize(1)
        assertThat(waiting.first().sandboxId).isEqualTo("sbx-2")
    }

    @Test
    fun `marks an admission as released`() {
        val store = storeOn()

        store.upsert("sbx-1", 1, null, "lanes", 1000, 1024, "routes", emptyList(), "running", 0)
        store.markReleased("sbx-1", 1, null)

        val running = store.listByState("running")
        val released = store.listByState("released")
        assertThat(running).isEmpty()
        assertThat(released).hasSize(1)
        assertThat(released.first().latestAttempt).isEqualTo(1)
    }
}
