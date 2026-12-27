package dev.kore.agentruntime.flags

import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ProviderEvaluation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger

class AppFlagsBreakerTest {
    private val flag = "agent-runtime.sandbox-api"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")
    private val transportFailure = "general error for flag: $flag; Connection refused"

    @Test
    fun `the breaker opens after 3 failures in a row and stays open for 10 seconds`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }

        flags.isOn(flag, "user-1")
        now = start.plusSeconds(10)
        flags.refresh()
        now = start.plusSeconds(20)
        flags.refresh()
        assertEquals(3, service.calls.get())

        now = start.plusSeconds(29)
        flags.refresh()
        assertEquals(3, service.calls.get(), "the breaker is still open at 29 seconds")

        now = start.plusSeconds(30)
        flags.refresh()
        assertEquals(4, service.calls.get(), "the breaker lets a call through at 30 seconds")
    }

    @Test
    fun `when the 10 seconds end the breaker lets one call through`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")
        assertEquals(3, service.calls.get())

        now = start.plusSeconds(10)
        flags.refresh()

        assertEquals(4, service.calls.get(), "three entries were due, and only one call went out")
    }

    @Test
    fun `a good answer from the call after the 10 seconds closes the breaker`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")
        service.reply = { good() }

        now = start.plusSeconds(10)
        flags.refresh()

        assertEquals(6, service.calls.get(), "the good answer closed the breaker, so the other two entries called too")
        assertTrue(flags.isOn(flag, "user-1"))
    }

    @Test
    fun `a refused answer from the call after the 10 seconds closes the breaker`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")
        service.reply = { notFound() }

        now = start.plusSeconds(10)
        flags.refresh()

        assertEquals(6, service.calls.get(), "the 404 answer showed the service is up, so the other two entries called too")
    }

    @Test
    fun `a refused answer ends a run of failures, so the breaker opens only on 3 in a row`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        service.reply = { notFound() }
        flags.refresh()
        service.reply = { transport() }

        flags.refresh()
        flags.refresh()
        assertEquals(4, service.calls.get(), "two failures after the 404 did not open the breaker")

        flags.refresh()
        assertEquals(5, service.calls.get(), "a third failure in a row is still admitted and opens the breaker")

        flags.refresh()
        assertEquals(5, service.calls.get(), "the breaker is open after the third failure in a row")
    }

    @Test
    fun `a failed call after the 10 seconds opens the breaker again for 10 seconds`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")

        now = start.plusSeconds(10)
        flags.refresh()
        assertEquals(4, service.calls.get(), "one probe call went out and failed")

        now = start.plusSeconds(15)
        flags.refresh()
        assertEquals(4, service.calls.get(), "the breaker opened again at 10 seconds")

        now = start.plusSeconds(20)
        flags.refresh()
        assertEquals(5, service.calls.get(), "the breaker lets the next call through at 20 seconds")
    }

    @Test
    fun `a 404 answer does not count as a failure`() {
        val service = ScriptedService { notFound() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")

        now = start.plusSeconds(10)
        flags.refresh()
        now = start.plusSeconds(20)
        flags.refresh()
        now = start.plusSeconds(30)
        flags.refresh()

        assertEquals(4, service.calls.get(), "three 404 answers in a row left the breaker closed")
    }

    @Test
    fun `an open breaker makes no call`() {
        val service = ScriptedService { transport() }
        var now = start
        val flags = AppFlags(service.provider()) { now }
        flags.isOn(flag, "user-1")
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")
        service.reply = { good() }

        now = start.plusSeconds(5)
        assertFalse(flags.isOn(flag, "user-4"), "a new pair reads off while the breaker is open")
        flags.refresh()

        assertEquals(3, service.calls.get(), "neither the new pair nor the refresh called the service")
    }

    private class ScriptedService(var reply: () -> ProviderEvaluation<Boolean>) {
        val calls = AtomicInteger()

        fun provider(): FeatureProvider {
            val provider = Mockito.mock(FeatureProvider::class.java)
            Mockito.`when`(
                provider.getBooleanEvaluation(
                    ArgumentMatchers.anyString(),
                    ArgumentMatchers.anyBoolean(),
                    ArgumentMatchers.any(),
                ),
            ).thenAnswer {
                calls.incrementAndGet()
                reply()
            }
            return provider
        }
    }

    private fun good(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(true).variant("on").reason("TARGETING_MATCH").build()

    private fun transport(): ProviderEvaluation<Boolean> = refusal(ErrorCode.GENERAL, transportFailure)

    private fun notFound(): ProviderEvaluation<Boolean> = refusal(ErrorCode.FLAG_NOT_FOUND, "flag: $flag not found")

    private fun refusal(code: ErrorCode, message: String): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(false).errorCode(code).errorMessage(message).build()
}
