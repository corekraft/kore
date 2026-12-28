package dev.kore.lanes.security

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.LinkedIssuesController
import dev.kore.lanes.probe.ProbeController
import dev.kore.lanes.view.LanesPagesController
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.Http403ForbiddenEntryPoint
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.security.web.util.matcher.AndRequestMatcher
import org.springframework.security.web.util.matcher.AnyRequestMatcher
import org.springframework.security.web.util.matcher.OrRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    @Bean
    fun filterChain(http: HttpSecurity, flags: FlagSource): SecurityFilterChain {
        val lanesPages = OrRequestMatcher(
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes/**"),
        )
        val signedInLanesPages = AndRequestMatcher(
            lanesPages,
            RequestMatcher { isOn(LanesPagesController.FLAG, flags) },
        )
        return http
            .csrf {
                it.ignoringRequestMatchers(
                    "/weights",
                    "/weights/*",
                    "/requests",
                    "/requests/*",
                    "/admissions/*",
                    "/events/stream",
                    "/claims",
                )
            }
            .exceptionHandling {
                it.defaultAuthenticationEntryPointFor(
                    LoginUrlAuthenticationEntryPoint(SIGN_IN_PATH),
                    signedInLanesPages,
                )
                it.defaultAuthenticationEntryPointFor(Http403ForbiddenEntryPoint(), AnyRequestMatcher.INSTANCE)
            }
            .authorizeHttpRequests {
                it.requestMatchers(signedInLanesPages).authenticated()
                it.requestMatchers(lanesPages).permitAll()
                it.requestMatchers(
                    "/health",
                    ProbeController.PATH,
                    "/weights",
                    "/weights/*",
                    "/requests",
                    "/requests/*",
                    "/admissions/*",
                    "/events/stream",
                    "/claims",
                    LinkedIssuesController.PATH,
                    "/actuator/health",
                    "/actuator/health/readiness",
                    "/actuator/health/liveness",
                ).permitAll().anyRequest().denyAll()
            }
            .build()
    }

    @Bean
    fun authorizer(): Authorizer = Authorizer { null }

    companion object {
        const val SIGN_IN_PATH = "/login"
    }
}
