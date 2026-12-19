package dev.kore.bff.flags

import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ProviderEvaluation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger

class AppFlagsHealthTest {
    private val flag = "golden-path-example-banner"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")
    private val targetingKey = "subject-7f3a-user-key"
    private val transportFailure = "general error for flag: $flag; Connection refused"

    @Test
    fun `the health state shows the four fields after a good answer and after three failures`() {
        val service = ScriptedService { good() }
        var now = start
        val flags = AppFlags(service.provider()) { now }

        flags.isOn(flag, "user-1")

        val afterGood = flags.health()
        assertEquals(start, afterGood.lastGoodAt, "the last good answer is the first call's time")
        assertEquals(0, afterGood.failuresInARow, "a good answer leaves no failure in a row")
        assertFalse(afterGood.breakerOpen, "the breaker is closed after a good answer")
        assertEquals(1, afterGood.entries, "one pair is held after one read")

        service.reply = { transport() }
        now = start.plusSeconds(5)
        flags.isOn(flag, "user-2")
        flags.isOn(flag, "user-3")
        flags.isOn(flag, "user-4")

        val afterFailures = flags.health()
        assertEquals(start, afterFailures.lastGoodAt, "three failures do not move the last good answer")
        assertEquals(3, afterFailures.failuresInARow, "three failures in a row are counted")
        assertTrue(afterFailures.breakerOpen, "the breaker opens after three failures in a row")
        assertEquals(4, afterFailures.entries, "four pairs are held after four reads")
    }

    @Test
    fun `the health state has no last good answer before the first good answer`() {
        val service = ScriptedService { transport() }
        val flags = AppFlags(service.provider()) { start }

        flags.isOn(flag, "user-1")

        val health = flags.health()
        assertNull(health.lastGoodAt, "no good answer has come yet")
        assertEquals(1, health.failuresInARow, "the one failed call is counted")
    }

    @Test
    fun `no field of the health state holds a targeting key`() {
        val service = ScriptedService { good() }
        val flags = AppFlags(service.provider()) { start }
        flags.isOn(flag, targetingKey)

        val health = flags.health()

        val fieldTypes = AppFlagsHealth::class.java.declaredFields.map { it.type }
        assertFalse(fieldTypes.contains(String::class.java), "no field of the health state is a string")
        assertFalse(health.toString().contains(targetingKey), "the health state prints no targeting key")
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

    private fun transport(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>()
            .value(false)
            .errorCode(ErrorCode.GENERAL)
            .errorMessage(transportFailure)
            .build()
}
