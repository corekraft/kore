package dev.kore.lanes

import java.time.Duration
import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties(prefix = "lanes")
data class LanesSettings(
    val envoyOf: Map<String, String> = emptyMap(),
    val eventStreamKeepaliveInterval: Duration = DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL,
) {
    companion object {
        val DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL: Duration = Duration.ofSeconds(15)
    }
}
