package dev.kore.agentruntime.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class AppFlagsLogTest {
    private val on = """{"key":"$SANDBOX_API","value":true,"reason":"TARGETING_MATCH","variant":"on"}"""

    private fun CapturedOutput.count(text: String): Int = all.split(text).size - 1

    @Test
    fun `each cause of a missing answer is logged once with its fix, and never with the subject or the key`(
        output: CapturedOutput,
    ) {
        val fixes = mapOf(
            401 to "Flagger refused the app key",
            403 to "Flagger refused the app key",
            404 to "Flagger holds no flag of this name for this app",
            400 to "Flagger refused the read with the code INVALID_CONTEXT",
            503 to "Flagger gives no answer",
        )
        fixes.forEach { (status, text) ->
            StubOfrepServer().use { stub ->
                stub.record(SANDBOX_API, status, "{}")
                val before = output.count(text)
                val flags = AppFlags.withOfrep(stub.baseUrl, "secret-key")

                assertFalse(flags.isOn(SANDBOX_API, "subject-1"))
                assertFalse(flags.isOn(SANDBOX_API, "subject-2"))

                assertEquals(before + 1, output.count(text), "status $status")
            }
        }
        assertTrue("agent-runtime.flagger.key-file" in output.all)
        assertFalse("subject-" in output.all)
        assertFalse("secret-key" in output.all)
    }

    @Test
    fun `a cause that comes back after a good answer is logged again`(output: CapturedOutput) {
        StubOfrepServer().use { stub ->
            val flags = AppFlags.withOfrep(stub.baseUrl, "secret-key")
            listOf(401 to "{}", 200 to on, 401 to "{}").forEach { (status, body) ->
                stub.record(SANDBOX_API, status, body)
                flags.isOn(SANDBOX_API, "subject-1")
                flags.refresh()
            }
        }

        assertEquals(2, output.count("Flagger refused the app key"))
    }
}
