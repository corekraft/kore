package dev.kore.agentruntime.flags

import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ProviderEvaluation
import java.util.concurrent.ScheduledExecutorService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito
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
        val notBoolean = """{"key":"$SANDBOX_API","value":"yes","reason":"TARGETING_MATCH","variant":"on"}"""
        val fixes = listOf(
            Triple(401, "{}", "Check the key in agent-runtime.flagger.key-file"),
            Triple(403, "{}", "Check the key in agent-runtime.flagger.key-file"),
            Triple(404, "{}", "Declare the flag in Flagger."),
            Triple(400, "{}", "use the same version of OFREP"),
            Triple(429, "{}", "raise the limit in front of Flagger"),
            Triple(200, notBoolean, "Declare the flag in Flagger as a flag of true and false"),
            Triple(200, "not json", "A 5xx error page of Flagger or of a proxy also gives this"),
            Triple(503, "", "A 5xx error page of Flagger or of a proxy also gives this"),
            Triple(503, "{}", "Check that Flagger runs at agent-runtime.flagger.base-url"),
        )
        fixes.forEach { (status, body, text) ->
            StubOfrepServer().use { stub ->
                stub.record(SANDBOX_API, status, body)
                val before = output.count(text)
                val flags = AppFlags.withOfrep(stub.baseUrl, "secret-key")

                assertFalse(flags.isOn(SANDBOX_API, "subject-1"))
                assertFalse(flags.isOn(SANDBOX_API, "subject-2"))

                assertEquals(before + 1, output.count(text), "status $status, $body")
            }
        }
        assertFalse("subject-" in output.all)
        assertFalse("secret-key" in output.all)
    }

    @Test
    fun `a read in the Retry-After time sends no request and still names the rate limit`(output: CapturedOutput) {
        StubOfrepServer().use { stub ->
            stub.record(SANDBOX_API, 429, "{}", retryAfter = "60")
            val flags = AppFlags.withOfrep(stub.baseUrl, "secret-key")

            assertFalse(flags.isOn(SANDBOX_API, "subject-1"))
            assertFalse(flags.isOn(SANDBOX_API, "subject-2"))

            assertEquals(1, stub.calls)
            assertEquals(1, output.count("Flagger limits the rate of the reads"))
            assertEquals(0, output.count("Flagger gives no answer"))
        }
    }

    @Test
    fun `an error that is not of OpenFeature in a refresh is logged with its stack, and the schedule goes on`(
        output: CapturedOutput,
    ) {
        var fails = false
        var reads = 0
        val provider = Mockito.mock(FeatureProvider::class.java) {
            reads++
            if (fails) throw IllegalStateException("a defect")
            ProviderEvaluation.builder<Boolean>().value(true).build()
        }
        val flags = AppFlags(provider)
        assertTrue(flags.isOn(SANDBOX_API, "subject-1"))
        val scheduler = Mockito.mock(ScheduledExecutorService::class.java)
        flags.startRefresh(scheduler)
        val task = Mockito.mockingDetails(scheduler).invocations.single().getArgument<Runnable>(0)

        fails = true
        task.run()
        fails = false
        task.run()

        assertEquals(3, reads)
        assertTrue(flags.isOn(SANDBOX_API, "subject-1"))
        assertEquals(1, output.count("The refresh of the flags failed"))
        assertTrue("java.lang.IllegalStateException: a defect" in output.all)
        assertFalse("subject-" in output.all)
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
