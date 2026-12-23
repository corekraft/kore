package dev.kore.agentruntime.admission

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LocalAdmissionTest {
    private val admission = LocalAdmission()

    private fun large(id: String) =
        AdmissionRequest(id, "factory", "agent-runtime", "sandboxes", 3000, 5320, listOf("postgresql"))

    private fun small(id: String) = large(id).copy(cpuMillis = 500, memoryMiB = 1024, services = emptyList())

    @Test
    fun `the fifth sandbox of 5320 MiB waits and starts after a release`() {
        (1..4).forEach { assertEquals(Admission.Start, admission.admit(large("large-$it"))) }

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(large("large-5")))
        assertTrue("4 sandboxes of 5320 MiB or more" in waiting.reason, waiting.reason)

        admission.release("large-1")

        assertEquals(Admission.Start, admission.admit(large("large-5")))
    }

    @Test
    fun `the ninth sandbox waits`() {
        (1..8).forEach { assertEquals(Admission.Start, admission.admit(small("small-$it"))) }

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(small("small-9")))
        assertEquals("8 sandboxes run, which is the limit. Send the start again after a sandbox stops.", waiting.reason)
    }

    @Test
    fun `a second admit for one sandbox counts one time`() {
        repeat(2) { assertEquals(Admission.Start, admission.admit(large("large-1"))) }

        (2..4).forEach { assertEquals(Admission.Start, admission.admit(large("large-$it"))) }
    }

    @Test
    fun `a release of an unknown sandbox does nothing`() {
        (1..8).forEach { admission.admit(small("small-$it")) }

        admission.release("nobody")

        assertInstanceOf(Admission.Wait::class.java, admission.admit(small("small-9")))
    }

    @Test
    fun `refuses another shape for a held sandbox and names the release`() {
        (1..4).forEach { admission.admit(large("large-$it")) }
        admission.admit(large("large-5"))

        listOf("large-1", "large-5").forEach { id ->
            val refused = assertInstanceOf(
                Admission.Refused::class.java,
                admission.admit(large(id).copy(cpuMillis = 2000)),
            )
            assertEquals("shape-conflict", refused.code)
            assertTrue("Release `$id`" in refused.message, refused.message)
        }
    }

    @Test
    fun `waits when the memory of the node is in use`() {
        (1..2).forEach { admission.admit(large("large-$it").copy(memoryMiB = 10000)) }

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(small("small-1").copy(memoryMiB = 1281)))
        assertTrue("21280 MiB" in waiting.reason, waiting.reason)
        assertEquals(Admission.Start, admission.admit(small("small-2").copy(memoryMiB = 1280)))
    }

    @Test
    fun `waits when the cpu of the node is in use`() {
        admission.admit(small("small-1").copy(cpuMillis = 15500))

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(small("small-2").copy(cpuMillis = 501)))
        assertTrue("16000 millicpu" in waiting.reason, waiting.reason)
        assertEquals(Admission.Start, admission.admit(small("small-3")))
    }

    @Test
    fun `refuses a shape that an empty node cannot hold`() {
        listOf(small("small-1").copy(cpuMillis = 16001), small("small-1").copy(memoryMiB = 21281)).forEach {
            val refused = assertInstanceOf(Admission.Refused::class.java, admission.admit(it))

            assertEquals("shape-too-large", refused.code)
            assertTrue("Ask for a smaller shape" in refused.message, refused.message)
        }
        assertEquals(Admission.Start, admission.admit(small("small-1")))
    }

    @Test
    fun `refuses a cpu or memory below 1`() {
        listOf(small("small-1").copy(cpuMillis = 0), small("small-1").copy(memoryMiB = -1)).forEach {
            val refused = assertInstanceOf(Admission.Refused::class.java, admission.admit(it))

            assertEquals("bad-request", refused.code)
            assertTrue("to 1 or more" in refused.message, refused.message)
        }
    }

    @Test
    fun `an admit after a release is a new admission`() {
        admission.admit(large("large-1"))
        admission.release("large-1")

        assertEquals(Admission.Start, admission.admit(small("large-1")))
    }
}
