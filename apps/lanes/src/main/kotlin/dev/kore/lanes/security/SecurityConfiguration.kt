package dev.kore.lanes.security

import dev.kore.lanes.claims.NextClaimController
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.LinkedIssuesController
import dev.kore.lanes.probe.ProbeController
import dev.kore.lanes.view.LanesPagesController
import dev.kore.lanes.wayfinder.WayfinderController
import dev.kore.lanes.wayfinder.goals.GoalsController
import dev.kore.lanes.wayfinder.lanes.OpenLaneController
import org.springframework.beans.factory.annotation.Value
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
        val laneRecord = PathPatternRequestMatcher.withDefaults().matcher("/lanes/*/record")
        val lanesPages = AndRequestMatcher(
            OrRequestMatcher(
                PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes"),
                PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/lanes/**"),
            ),
            RequestMatcher { !laneRecord.matches(it) },
        )
        val signedInLanesPages = AndRequestMatcher(
            lanesPages,
            RequestMatcher { isOn(LanesPagesController.FLAG, flags) },
        )
        return http
            .csrf {
                it.ignoringRequestMatchers(
                    GoalsController.PATH,
                    "/weights",
                    "/weights/*",
                    "/slots",
                    "/queues",
                    "/queues/*",
                    "/requests",
                    "/requests/*",
                    "/spend",
                    "/products/*/numbers",
                    "/requests/*/grilling",
                    "/requests/*/specced",
                    "/requests/*/close",
                    "/requests/*/timeline",
                    "/admissions/*",
                    "/events/stream",
                    "/claims",
                    "/claims/*/give-back",
                    "/claims/*/end",
                    "/wayfinder/slices/*/start",
                    NextClaimController.PATH,
                    OpenLaneController.PATH,
                    "/lanes/*/record",
                    "/wayfinder/slices/*/blockers",
                    "/wayfinder/slices",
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
                    WayfinderController.PATH,
                    GoalsController.PATH,
                    OpenLaneController.PATH,
                    "/wayfinder/goals/*/next",
                    "/wayfinder/slices",
                    "/wayfinder/slices/*",
                    "/wayfinder/reviews",
                    "/weights",
                    "/weights/*",
                    "/slots",
                    "/queues",
                    "/queues/*",
                    "/requests",
                    "/requests/*",
                    "/spend",
                    "/products/*/numbers",
                    "/requests/*/grilling",
                    "/requests/*/specced",
                    "/requests/*/close",
                    "/requests/*/timeline",
                    "/admissions/*",
                    "/events/stream",
                    "/claims",
                    "/claims/*/give-back",
                    "/claims/*/end",
                    "/lanes/*/record",
                    "/wayfinder/slices/*/blockers",
                    "/wayfinder/slices/*/start",
                    LinkedIssuesController.PATH,
                    NextClaimController.PATH,
                    "/actuator/health",
                    "/actuator/health/readiness",
                    "/actuator/health/liveness",
                ).permitAll()
                it.requestMatchers(HttpMethod.GET, "/claims", "/claims/*").permitAll()
                it.anyRequest().denyAll()
            }
            .build()
    }

    @Bean
    fun authorizer(
        @Value("\${lanes.platform.issuer:}")
        issuer: String,
        @Value("\${lanes.platform.jwk-set-uri:}")
        jwkSetUri: String,
    ): Authorizer = PlatformTokenAuthorizer(issuer, jwkSetUri)

    companion object {
        const val SIGN_IN_PATH = "/login"
    }
}
