package dev.kore.agentruntime.admission

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LocalAdmissionTest {
    private val admission = LocalAdmission()

    private fun large(id: String) =
        AdmissionRequest(id, "factory", "agent-runtime", "sandboxes", 4000, 5320, listOf("postgresql"))

    private fun small(id: String) = large(id).copy(memoryMiB = 5319, services = emptyList())

    @Test
    fun `the fifth sandbox of 5320 MiB waits and starts after a release`() {
        (1..4).forEach { assertEquals(Admission.Start, admission.admit(large("large-$it"))) }

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(large("large-5")))
        assertTrue("4 sandboxes of 5320 MiB or more" in waiting.reason, waiting.reason)
        assertEquals(Admission.Start, admission.admit(small("small-1")))

        admission.release("large-1")

        assertEquals(Admission.Start, admission.admit(large("large-5")))
    }

    @Test
    fun `the ninth sandbox waits`() {
        (1..8).forEach { assertEquals(Admission.Start, admission.admit(small("small-$it"))) }

        val waiting = assertInstanceOf(Admission.Wait::class.java, admission.admit(small("small-9")))
        assertTrue("8 sandboxes" in waiting.reason, waiting.reason)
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
    fun `an admit after a release is a new admission`() {
        admission.admit(large("large-1"))
        admission.release("large-1")

        assertEquals(Admission.Start, admission.admit(small("large-1")))
    }
}
