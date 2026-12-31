package dev.kore.lanes

import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesSettingsTest {
    @Test
    fun `defaults the event stream keepalive interval to 15 seconds`() {
        assertThat(LanesSettings().eventStreamKeepaliveInterval).isEqualTo(Duration.ofSeconds(15))
    }

    @Test
    fun `refuses a zero event stream keepalive interval at start`() {
        assertThatThrownBy { LanesSettings(eventStreamKeepaliveInterval = Duration.ZERO) }
            .hasMessageContaining("eventStreamKeepaliveInterval")
    }

    @Test
    fun `refuses a negative event stream keepalive interval at start`() {
        assertThatThrownBy { LanesSettings(eventStreamKeepaliveInterval = Duration.ofSeconds(-1)) }
            .hasMessageContaining("eventStreamKeepaliveInterval")
    }
}
