package dev.kore.lanes

import java.time.Duration
import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties(prefix = "lanes")
data class LanesSettings(
    val envoyOf: Map<String, String> = emptyMap(),
    val eventStreamKeepaliveInterval: Duration = DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL,
    val eventStreamWriteTimeout: Duration = DEFAULT_EVENT_STREAM_WRITE_TIMEOUT,
) {
    init {
        require(eventStreamKeepaliveInterval > Duration.ZERO) {
            "eventStreamKeepaliveInterval must be above zero, " +
                "but it is $eventStreamKeepaliveInterval. " +
                "Set lanes.event-stream-keepalive-interval to a duration above zero, such as PT15S."
        }
        require(eventStreamWriteTimeout > Duration.ZERO) {
            "eventStreamWriteTimeout must be above zero, " +
                "but it is $eventStreamWriteTimeout. " +
                "Set lanes.event-stream-write-timeout to a duration above zero, such as PT60S."
        }
    }

    companion object {
        val DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL: Duration = Duration.ofSeconds(15)
        val DEFAULT_EVENT_STREAM_WRITE_TIMEOUT: Duration = Duration.ofSeconds(60)
    }
}
