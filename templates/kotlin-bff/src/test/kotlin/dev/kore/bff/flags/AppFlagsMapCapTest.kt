package dev.kore.bff.flags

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

class AppFlagsMapCapTest {
    private val flag = "golden-path-example-banner"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")

    @Test
    fun `the map never passes 10 000 entries`() {
        val service = FakeFlagService()
        val flags = AppFlags(service.provider()) { start }

        repeat(10_001) { flags.isOn(flag, "user-$it") }

        assertEquals(10_000, flags.entryCount)
    }

    @Test
    fun `a new entry over the cap evicts the entry read longest ago`() {
        val service = FakeFlagService()
        val flags = AppFlags(service.provider()) { start }
        repeat(10_000) { flags.isOn(flag, "user-$it") }
        assertEquals(10_000, service.calls.get())

        assertTrue(flags.isOn(flag, "user-0"))
        assertEquals(10_000, service.calls.get())

        flags.isOn(flag, "user-10000")
        assertEquals(10_001, service.calls.get())

        assertTrue(flags.isOn(flag, "user-0"))
        assertEquals(10_001, service.calls.get())

        flags.isOn(flag, "user-1")
        assertEquals(10_002, service.calls.get())
    }

    @Test
    fun `an evicted entry loses its last good answer, so it reads off while the service is down`() {
        val service = FakeFlagService()
        val flags = AppFlags(service.provider()) { start }
        repeat(10_001) { flags.isOn(flag, "user-$it") }

        service.reply = { transportFailure() }

        assertTrue(flags.isOn(flag, "user-10000"))
        assertFalse(flags.isOn(flag, "user-0"))
    }

    private inner class FakeFlagService {
        val calls = AtomicInteger()
        var reply: () -> ProviderEvaluation<Boolean> = { good() }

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

    private fun transportFailure(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>()
            .value(false)
            .errorCode(ErrorCode.GENERAL)
            .errorMessage("general error for flag: $flag; Connection refused")
            .build()
}
