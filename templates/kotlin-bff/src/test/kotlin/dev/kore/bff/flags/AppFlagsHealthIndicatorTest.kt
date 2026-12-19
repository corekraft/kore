package dev.kore.bff.flags

import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.health.contributor.Status
import java.time.Instant

class AppFlagsHealthIndicatorTest {
    private val wrapper: AppFlags = Mockito.mock(AppFlags::class.java)
    private val provider: ObjectProvider<AppFlags> = Mockito.mock(ObjectProvider::class.java) as ObjectProvider<AppFlags>
    private val meters = SimpleMeterRegistry()

    init {
        Mockito.`when`(provider.getIfAvailable()).thenReturn(wrapper)
    }

    @Test
    fun `the readiness view reports UP with the four fields of the wrapper's health state`() {
        Mockito.`when`(wrapper.health()).thenReturn(
            AppFlagsHealth(
                lastGoodAt = Instant.parse("2026-12-18T10:00:00Z"),
                failuresInARow = 3,
                breakerOpen = true,
                entries = 4,
            ),
        )

        val health = AppFlagsHealthIndicator(provider, meters).health()

        assertEquals(Status.UP, health.status, "the indicator always reports UP, so the pod stays ready")
        assertEquals("2026-12-18T10:00:00Z", health.details["last_good_at"], "the last good answer is shown")
        assertEquals(3, health.details["failures_in_a_row"], "the failures in a row are shown")
        assertEquals(true, health.details["breaker_open"], "the breaker state is shown")
        assertEquals(4, health.details["entries"], "the number of held pairs is shown")
    }

    @Test
    fun `the readiness view shows never for the last good answer before the first good answer`() {
        Mockito.`when`(wrapper.health()).thenReturn(
            AppFlagsHealth(lastGoodAt = null, failuresInARow = 1, breakerOpen = false, entries = 1),
        )

        val health = AppFlagsHealthIndicator(provider, meters).health()

        assertEquals("never", health.details["last_good_at"], "no good answer has come yet")
    }

    @Test
    fun `the readiness view reports UP with no details when no app flag wrapper is wired`() {
        Mockito.`when`(provider.getIfAvailable()).thenReturn(null)

        val health = AppFlagsHealthIndicator(provider, meters).health()

        assertEquals(Status.UP, health.status, "a missing wrapper does not make the pod unready")
        assertTrue(health.details.isEmpty(), "no wrapper means no state to show")
    }

    @Test
    fun `registers one gauge each for failures in a row, the breaker and the entries`() {
        AppFlagsHealthIndicator(provider, meters)

        assertNotNull(meters.find("app.flags.failures_in_a_row").gauge(), "the failures gauge is in the registry")
        assertNotNull(meters.find("app.flags.breaker_open").gauge(), "the breaker gauge is in the registry")
        assertNotNull(meters.find("app.flags.entries").gauge(), "the entries gauge is in the registry")
    }

    @Test
    fun `the gauges read the wrapper's health state, with the breaker as one or zero`() {
        Mockito.`when`(wrapper.health()).thenReturn(
            AppFlagsHealth(lastGoodAt = null, failuresInARow = 2, breakerOpen = true, entries = 5),
        )

        AppFlagsHealthIndicator(provider, meters)

        assertEquals(2.0, meters.find("app.flags.failures_in_a_row").gauge()!!.value(), "two failures in a row")
        assertEquals(1.0, meters.find("app.flags.breaker_open").gauge()!!.value(), "an open breaker is one")
        assertEquals(5.0, meters.find("app.flags.entries").gauge()!!.value(), "five pairs are held")
    }
}
