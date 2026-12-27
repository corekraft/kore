package dev.kore.lanes.flags

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class FlagConfiguration {
    @Bean
    fun flagSource(): FlagSource {
        val manifest = FlagManifest.bundled()
        return { flagName -> manifest.defaultState(flagName) }
    }
}
