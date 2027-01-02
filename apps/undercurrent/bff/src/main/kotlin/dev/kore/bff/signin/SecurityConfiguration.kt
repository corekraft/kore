package dev.kore.bff.signin

import dev.kore.bff.cockpit.FACTORY_PATH
import dev.kore.bff.cockpit.INGEST_PATH
import dev.kore.bff.cockpit.LANE_PATH
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.liveness.LIVENESS_FLAG
import dev.kore.bff.liveness.LIVENESS_PATH
import dev.kore.bff.registration.REGISTRATION_PATH
import dev.kore.bff.session.SessionLimitFilter
import dev.kore.bff.session.askForRecentSignIn
import dev.kore.bff.wayfinder.WAYFINDER_PATH
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import java.time.Clock
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.core.env.Environment
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.registration.ClientRegistrations
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.context.SecurityContextHolderFilter
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    @Bean
    fun signinSettings(environment: Environment): SigninSettings = SigninSettings.from {
        environment.getProperty(it)
    }

    @Bean
    fun clientRegistrationRepository(settings: SigninSettings): ClientRegistrationRepository =
        when (settings) {
            SigninSettings.Disabled -> {
                NoClientRegistrations
            }

            is SigninSettings.Enabled -> {
                InMemoryClientRegistrationRepository(
                    ClientRegistrations.fromIssuerLocation(settings.issuerUri)
                        .registrationId(REGISTRATION_ID)
                        .clientId(settings.clientId)
                        .clientSecret(settings.clientSecret())
                        .scope("openid", "profile")
                        .build()
                )
            }
        }

    @Bean fun authorizedClientRepository(): OAuth2AuthorizedClientRepository = NoAuthorizedClients

    @Bean fun sessionClock(): Clock = Clock.systemUTC()

    @Bean
    fun filterChain(
        http: HttpSecurity,
        settings: SigninSettings,
        registrations: ClientRegistrationRepository,
        flags: FlagStates,
        clock: Clock,
    ): SecurityFilterChain =
        when (settings) {
            SigninSettings.Disabled -> {
                http
                    .authorizeHttpRequests { it.anyRequest().permitAll() }
                    .csrf { it.disable() }
                    .headers { it.disable() }
                    .build()
            }

            is SigninSettings.Enabled -> {
                http
                    .authorizeHttpRequests { authorize ->
                        RoutePolicy.publicPatterns.forEach {
                            authorize.requestMatchers(it).permitAll()
                        }
                        authorize.requestMatchers(livenessWhileOn(flags)).permitAll()
                        authorize.anyRequest().authenticated()
                    }
                    .csrf { it.ignoringRequestMatchers("/api/tiles") }
                    .addFilterAfter(
                        SessionLimitFilter(flags, clock::instant),
                        SecurityContextHolderFilter::class.java,
                    )
                    .oauth2Login { login ->
                        login.authorizationEndpoint {
                            it.authorizationRequestResolver(signInRequests(registrations, flags))
                        }
                    }
                    .build()
            }
        }

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    fun publisherIngestFilterChain(http: HttpSecurity): SecurityFilterChain =
        http
            .securityMatchers { matchers -> BEARER_PATHS.forEach { matchers.requestMatchers(it) } }
            .authorizeHttpRequests { it.anyRequest().permitAll() }
            .csrf { it.disable() }
            .build()

    private fun signInRequests(
        registrations: ClientRegistrationRepository,
        flags: FlagStates,
    ): DefaultOAuth2AuthorizationRequestResolver =
        DefaultOAuth2AuthorizationRequestResolver(
                registrations,
                OAuth2AuthorizationRequestRedirectFilter.DEFAULT_AUTHORIZATION_REQUEST_BASE_URI,
            )
            .apply { setAuthorizationRequestCustomizer { askForRecentSignIn(flags, it) } }

    private fun livenessWhileOn(flags: FlagStates): RequestMatcher {
        val route = PathPatternRequestMatcher.pathPattern(LIVENESS_PATH)
        return RequestMatcher { route.matches(it) && LIVENESS_FLAG in flags.onNames() }
    }

    companion object {
        const val REGISTRATION_ID = "golden-path"
        val BEARER_PATHS: List<String> =
            listOf(INGEST_PATH, LANE_PATH, FACTORY_PATH, REGISTRATION_PATH, WAYFINDER_PATH)
    }

    private object NoClientRegistrations : ClientRegistrationRepository {
        override fun findByRegistrationId(registrationId: String): ClientRegistration? = null
    }

    private object NoAuthorizedClients : OAuth2AuthorizedClientRepository {
        override fun <T : OAuth2AuthorizedClient> loadAuthorizedClient(
            clientRegistrationId: String,
            principal: Authentication,
            request: HttpServletRequest,
        ): T? = null

        override fun saveAuthorizedClient(
            authorizedClient: OAuth2AuthorizedClient,
            principal: Authentication,
            request: HttpServletRequest,
            response: HttpServletResponse,
        ) = Unit

        override fun removeAuthorizedClient(
            clientRegistrationId: String,
            principal: Authentication,
            request: HttpServletRequest,
            response: HttpServletResponse,
        ) = Unit
    }
}
