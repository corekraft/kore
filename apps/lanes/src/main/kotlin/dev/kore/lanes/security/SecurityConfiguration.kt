package dev.kore.lanes.security

import dev.kore.lanes.probe.ProbeController
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.web.SecurityFilterChain

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    @Bean
    fun filterChain(http: HttpSecurity): SecurityFilterChain =
        http
            .csrf { it.ignoringRequestMatchers("/weights", "/weights/*", "/admissions/*", "/claims") }
            .authorizeHttpRequests {
                it.requestMatchers("/health", "/error", ProbeController.PATH, "/weights", "/weights/*", "/admissions/*", "/claims").permitAll().anyRequest().denyAll()
            }
            .build()

    @Bean
    fun authorizer(): Authorizer = Authorizer { null }
}
