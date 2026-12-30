package dev.kore.lanes

import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LanesSettingsTest {
    @Test
    fun `defaults the event stream keepalive interval to 15 seconds`() {
        assertThat(LanesSettings().eventStreamKeepaliveInterval).isEqualTo(Duration.ofSeconds(15))
    }
}
