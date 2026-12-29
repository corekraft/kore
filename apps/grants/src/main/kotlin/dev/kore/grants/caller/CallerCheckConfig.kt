package dev.kore.grants.caller

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(CallerTokenSettings::class)
class CallerCheckConfig(private val settings: CallerTokenSettings, environment: Environment) {
    init {
        requireCallerCheckStart(
            enabled = environment.getProperty(CALLER_CHECK_PROPERTY, Boolean::class.java, false),
            settings = settings,
            flagsOn = CALLER_CHECK_FLAGS.filter { environment.getProperty(it, Boolean::class.java, false) },
        )
    }

    @Bean
    @ConditionalOnProperty(name = [CALLER_CHECK_PROPERTY], havingValue = "true")
    fun callerCheck(): CallerCheck = CallerCheck.of(settings.issuer, settings.jwkSetUri, settings.personClients)
}
