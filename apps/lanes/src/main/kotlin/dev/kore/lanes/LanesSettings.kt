package dev.kore.lanes

import java.time.Duration
import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties(prefix = "lanes")
data class LanesSettings(
    val envoyOf: Map<String, String> = emptyMap(),
    val eventStreamKeepaliveInterval: Duration = DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL,
) {
    init {
        require(eventStreamKeepaliveInterval > Duration.ZERO) {
            "eventStreamKeepaliveInterval must be above zero, " +
                "but it is $eventStreamKeepaliveInterval. " +
                "Set lanes.event-stream-keepalive-interval to a duration above zero, such as PT15S."
        }
    }

    companion object {
        val DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL: Duration = Duration.ofSeconds(15)
    }
}
