package dev.kore.lanes.security

import dev.kore.lanes.probe.ProbeController
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint
import org.springframework.security.web.util.matcher.OrRequestMatcher
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    @Bean
    fun filterChain(http: HttpSecurity): SecurityFilterChain =
        http
            .csrf { it.ignoringRequestMatchers("/weights", "/weights/*", "/admissions/*") }
            .exceptionHandling {
                it.defaultAuthenticationEntryPointFor(
                    LoginUrlAuthenticationEntryPoint(SIGN_IN_PATH),
                    OrRequestMatcher(
                        PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes"),
                        PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes/**"),
                    ),
                )
            }
            .authorizeHttpRequests {
                it.requestMatchers("/lanes", "/lanes/**").authenticated()
                it.requestMatchers(
                    "/health",
                    ProbeController.PATH,
                    "/weights",
                    "/weights/*",
                    "/admissions/*",
                    "/actuator/health",
                    "/actuator/health/readiness",
                    "/actuator/health/liveness",
                ).permitAll().anyRequest().denyAll()
            }
            .build()

    @Bean
    fun authorizer(): Authorizer = Authorizer { null }

    companion object {
        const val SIGN_IN_PATH = "/login"
    }
}
