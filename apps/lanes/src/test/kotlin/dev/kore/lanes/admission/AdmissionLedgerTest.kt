package dev.kore.lanes.admission

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class AdmissionLedgerTest {
    private val largeMemory = 5320
    private val ledger = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280)

    private fun AdmissionLedger.small(id: String) = admit(id, 1, "lanes", 1000, 1024)

    private fun AdmissionLedger.large(id: String) = admit(id, 1, "lanes", 1000, largeMemory)

    @Test
    fun `makes the fifth large sandbox wait and starts no small one before it`() {
        (1..4).forEach { assertThat(ledger.large("large-$it")).isEqualTo(Admission.Start) }

        assertThat(ledger.large("large-5")).isEqualTo(Admission.Wait(FullLimit.MEMORY))
        assertThat(ledger.small("small")).isEqualTo(Admission.Wait(FullLimit.MEMORY))
    }

    @Test
    fun `names the cpu sum when the cpu is full`() {
        assertThat(ledger.admit("a", 1, "lanes", 16000, 1024)).isEqualTo(Admission.Start)

        assertThat(ledger.small("b")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `names the memory sum when the memory is full`() {
        assertThat(ledger.admit("a", 1, "lanes", 1000, 21280)).isEqualTo(Admission.Start)

        assertThat(ledger.small("b")).isEqualTo(Admission.Wait(FullLimit.MEMORY))
    }

    @Test
    fun `names the sandbox count when eight sandboxes run`() {
        (1..8).forEach { assertThat(ledger.small("s-$it")).isEqualTo(Admission.Start) }

        assertThat(ledger.small("s-9")).isEqualTo(Admission.Wait(FullLimit.SANDBOXES))
    }

    @Test
    fun `names the large sandbox count and counts a sandbox of the large memory as large`() {
        val roomy = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 64000)
        (1..4).forEach { roomy.large("large-$it") }

        assertThat(roomy.admit("below", 1, "lanes", 1000, largeMemory - 1)).isEqualTo(Admission.Start)
        assertThat(roomy.large("large-5")).isEqualTo(Admission.Wait(FullLimit.LARGE_SANDBOXES))
    }

    @Test
    fun `starts the oldest waiter after a release`() {
        ledger.admit("running", 1, "lanes", 16000, 1024)
        ledger.admit("oldest", 1, "lanes", 16000, 1024)
        ledger.admit("newer", 1, "lanes", 16000, 1024)

        ledger.release("running", 1)

        assertThat(ledger.get("oldest")).isEqualTo(Admission.Start)
        assertThat(ledger.get("newer")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `starts no later waiter while the oldest does not fit`() {
        ledger.admit("first", 1, "lanes", 8000, 1024)
        ledger.admit("second", 1, "lanes", 8000, 1024)
        ledger.admit("oldest", 1, "lanes", 16000, 1024)
        ledger.admit("newer", 1, "lanes", 1000, 1024)

        ledger.release("first", 1)

        assertThat(ledger.get("oldest")).isEqualTo(Admission.Wait(FullLimit.CPU))
        assertThat(ledger.get("newer")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `starts each waiter that fits after one release`() {
        ledger.admit("running", 1, "lanes", 16000, 1024)
        ledger.small("a")
        ledger.small("b")

        ledger.release("running", 1)

        assertThat(ledger.get("a")).isEqualTo(Admission.Start)
        assertThat(ledger.get("b")).isEqualTo(Admission.Start)
    }

    @Test
    fun `starts the next waiter when the oldest waiter is released`() {
        ledger.admit("running", 1, "lanes", 8000, 1024)
        ledger.admit("oldest", 1, "lanes", 16000, 1024)
        ledger.small("newer")

        ledger.release("oldest", 1)

        assertThat(ledger.get("newer")).isEqualTo(Admission.Start)
        assertThat(ledger.get("oldest")).isNull()
    }

    @Test
    fun `adds nothing for a repeat of admit`() {
        assertThat(ledger.admit("a", 1, "lanes", 8000, 1024)).isEqualTo(Admission.Start)
        assertThat(ledger.admit("a", 1, "lanes", 8000, 1024)).isEqualTo(Admission.Start)

        assertThat(ledger.admit("b", 1, "lanes", 8000, 1024)).isEqualTo(Admission.Start)
        assertThat(ledger.small("c")).isEqualTo(Admission.Wait(FullLimit.CPU))
        assertThat(ledger.small("c")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `changes no sum for a repeat of release or an unknown id`() {
        ledger.admit("a", 1, "lanes", 8000, 1024)
        ledger.admit("b", 1, "lanes", 8000, 1024)

        ledger.release("a", 1)
        ledger.release("a", 1)
        ledger.release("unknown", 1)

        assertThat(ledger.admit("c", 1, "lanes", 8000, 1024)).isEqualTo(Admission.Start)
        assertThat(ledger.small("d")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `refuses a late put of a released attempt and holds no capacity`() {
        ledger.admit("a", 1, "lanes", 16000, 1024)
        ledger.release("a", 1)

        assertThatThrownBy { ledger.admit("a", 1, "lanes", 16000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
        assertThat(ledger.get("a")).isNull()
        assertThat(ledger.admit("b", 1, "lanes", 16000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `starts a retry of a released id only with a higher attempt, at the end of the wait list`() {
        ledger.admit("a", 1, "lanes", 16000, 1024)
        ledger.admit("b", 1, "lanes", 16000, 1024)
        ledger.release("a", 1)

        assertThat(ledger.get("a")).isNull()
        assertThat(ledger.admit("a", 2, "kore", 1000, 2048)).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `refuses an older attempt of a held id and changes nothing`() {
        ledger.admit("a", 1, "lanes", 1000, 1024)
        ledger.admit("a", 2, "lanes", 1000, 1024)

        assertThatThrownBy { ledger.admit("a", 1, "lanes", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 2")
        assertThat(ledger.admit("a", 2, "lanes", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `ignores a delayed delete of an older attempt, so the newer admission keeps its capacity`() {
        ledger.admit("a", 1, "lanes", 16000, 1024)
        ledger.admit("a", 2, "lanes", 16000, 1024)

        ledger.release("a", 1)

        assertThat(ledger.get("a")).isEqualTo(Admission.Start)
        assertThat(ledger.small("b")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `records a delete of an id it has not seen, so a late put of that attempt is refused`() {
        ledger.release("a", 1)

        assertThatThrownBy { ledger.admit("a", 1, "lanes", 16000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 1")
        assertThat(ledger.admit("b", 1, "lanes", 16000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `releases the held admission for a delete of a newer attempt, and refuses that attempt again`() {
        ledger.admit("a", 1, "lanes", 16000, 1024)

        ledger.release("a", 2)

        assertThat(ledger.get("a")).isNull()
        assertThatThrownBy { ledger.admit("a", 2, "lanes", 16000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
    }

    @Test
    fun `refuses a late put of a shape it refused once the held attempt is released, and holds no capacity`() {
        ledger.admit("filler", 1, "lanes", 16000, 1024)
        ledger.admit("a", 1, "lanes", 1000, 1024)
        assertThatThrownBy { ledger.admit("a", 2, "kore", 1000, 1024) }
            .isInstanceOf(ShapeConflict::class.java)

        ledger.release("a", 1)

        assertThatThrownBy { ledger.admit("a", 2, "kore", 1000, 1024) }
            .isInstanceOf(StaleAttempt::class.java)
            .hasMessageContaining("already saw attempt 2")
        assertThat(ledger.get("a")).isNull()
        ledger.release("filler", 1)
        assertThat(ledger.admit("b", 1, "lanes", 16000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `admits the call with the attempt that the shape conflict names, once the held attempt is released`() {
        ledger.admit("a", 1, "lanes", 1000, 1024)
        assertThatThrownBy { ledger.admit("a", 2, "kore", 1000, 1024) }
            .isInstanceOf(ShapeConflict::class.java)
            .hasMessageContaining("then send the call with an attempt above 2")

        ledger.release("a", 1)

        assertThat(ledger.admit("a", 3, "kore", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `records no attempt for a shape it refuses`() {
        assertThatThrownBy { ledger.admit("a", 1, "lanes", 16001, 1024) }
            .isInstanceOf(ShapeTooLarge::class.java)

        assertThat(ledger.admit("a", 1, "lanes", 1000, 1024)).isEqualTo(Admission.Start)
    }

    @Test
    fun `refuses another product, cpu or memory for a held id`() {
        ledger.admit("running", 1, "lanes", 16000, 1024)
        ledger.admit("waiting", 1, "lanes", 1000, 1024)

        listOf("running" to 16000, "waiting" to 1000).forEach { (id, cpu) ->
            listOf(
                Triple("kore", cpu, 1024),
                Triple("lanes", cpu - 1, 1024),
                Triple("lanes", cpu, 2048),
            ).forEach { (product, otherCpu, memory) ->
                assertThatThrownBy { ledger.admit(id, 1, product, otherCpu, memory) }
                    .isInstanceOf(ShapeConflict::class.java)
                    .hasMessageContaining("release(\"$id\", 1)")
            }
        }
    }

    @Test
    fun `refuses another lane or other services for a held id`() {
        ledger.admit("a", 1, "lanes", 1000, 1024, "routes", listOf("db", "cache"))

        listOf("ledger" to listOf("db", "cache"), "routes" to listOf("db")).forEach { (lane, services) ->
            assertThatThrownBy { ledger.admit("a", 1, "lanes", 1000, 1024, lane, services) }
                .isInstanceOf(ShapeConflict::class.java)
        }
        assertThat(ledger.admit("a", 1, "lanes", 1000, 1024, "routes", listOf("cache", "db"))).isEqualTo(Admission.Start)
    }

    @Test
    fun `refuses a shape that can never fit the node`() {
        listOf(16001 to 1024, 1000 to 21281).forEach { (cpu, memory) ->
            assertThatThrownBy { ledger.admit("a", 1, "lanes", cpu, memory) }
                .isInstanceOf(ShapeTooLarge::class.java)
                .hasMessageContaining("16000 millicpu and 21280 MiB")
        }
        assertThat(ledger.get("a")).isNull()
    }

    @Test
    fun `refuses a shape that a count limit of zero can never admit`() {
        val noLarge = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, maxLargeSandboxes = 0)
        val noSandbox = AdmissionLedger(nodeCpuMillis = 16000, nodeMemoryMiB = 21280, maxSandboxes = 0)

        assertThatThrownBy { noLarge.large("a") }
            .isInstanceOf(ShapeTooLarge::class.java)
            .hasMessageContaining("Raise maxLargeSandboxes above 0")
        assertThatThrownBy { noSandbox.small("a") }
            .isInstanceOf(ShapeTooLarge::class.java)
            .hasMessageContaining("Raise maxSandboxes above 0")
    }

    @Test
    fun `refuses a cpu or memory that is not positive and changes no sum`() {
        listOf(0 to 1024, -8000 to 1024, 1000 to 0, 1000 to -1024).forEach { (cpu, memory) ->
            assertThatThrownBy { ledger.admit("bad", 1, "lanes", cpu, memory) }
                .isInstanceOf(IllegalArgumentException::class.java)
                .hasMessageContaining("above 0")
        }

        assertThat(ledger.get("bad")).isNull()
        assertThat(ledger.admit("a", 1, "lanes", 16000, 1024)).isEqualTo(Admission.Start)
        assertThat(ledger.small("b")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    private var weights = mapOf("heavy" to 3L, "light" to 1L)
    private val weighted = AdmissionLedger(nodeCpuMillis = 4000, nodeMemoryMiB = 21280, weights = { weights })

    private fun AdmissionLedger.full(id: String, product: String) = admit(id, 1, product, 1000, 1024)

    @Test
    fun `starts the waiter of the product furthest below its weight after a release`() {
        (1..3).forEach { weighted.full("light-$it", "light") }
        weighted.full("heavy-1", "heavy")
        weighted.full("light-4", "light")
        weighted.full("heavy-2", "heavy")

        weighted.release("light-1", 1)

        assertThat(weighted.get("heavy-2")).isEqualTo(Admission.Start)
        assertThat(weighted.get("light-4")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }

    @Test
    fun `starts a product with no weight when no weighted product waits`() {
        (1..4).forEach { weighted.full("heavy-$it", "heavy") }
        weighted.full("unweighted-1", "unweighted")

        weighted.release("heavy-1", 1)

        assertThat(weighted.get("unweighted-1")).isEqualTo(Admission.Start)
    }

    @Test
    fun `gives a tie to the product with the oldest grant`() {
        weights = mapOf("alpha" to 1L, "beta" to 1L)
        val single = AdmissionLedger(nodeCpuMillis = 1000, nodeMemoryMiB = 21280, weights = { weights })
        single.full("alpha-1", "alpha")
        single.full("alpha-2", "alpha")
        single.full("beta-1", "beta")

        single.release("alpha-1", 1)

        assertThat(single.get("beta-1")).isEqualTo(Admission.Start)
        single.full("beta-2", "beta")
        single.release("beta-1", 1)
        assertThat(single.get("alpha-2")).isEqualTo(Admission.Start)
    }

    @Test
    fun `starts the waiter that new weights put first when it fits`() {
        weights = mapOf("heavy" to 1L)
        weighted.admit("running", 1, "other", 3000, 1024)
        weighted.admit("big", 1, "heavy", 2000, 1024)
        weighted.full("little", "light")

        weights = mapOf("light" to 1L)

        assertThat(weighted.get("little")).isEqualTo(Admission.Start)
        assertThat(weighted.get("big")).isEqualTo(Admission.Wait(FullLimit.CPU))
    }
}
