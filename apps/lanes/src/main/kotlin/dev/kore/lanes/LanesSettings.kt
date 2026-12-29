package dev.kore.lanes

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties(prefix = "lanes")
data class LanesSettings(
    val envoyOf: Map<String, String> = emptyMap(),
)
