package dev.kore.bff.registration

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.cockpit.MAX_BYTES
import dev.kore.bff.cockpit.SANDBOXES_FLAG
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SessionStoreSettings
import jakarta.servlet.http.HttpServletRequest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

internal const val REGISTRATION_FLAG = "undercurrent.registration"

private const val NOT_SET_UP_CAUSE = "The records database is not set up for undercurrent."
private const val NOT_SET_UP_FIX =
    "Set the records database settings of undercurrent, then post again."

@Configuration(proxyBeanMethods = false)
class RegistrationConfiguration {
    @Bean
    fun registrationCredential(environment: Environment): RegistrationCredentialCheck =
        registrationCredentialFrom(RegistrationSettings.from { environment.getProperty(it) })

    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun registrationRoute(
        environment: Environment,
        hikariSettings: HikariConfig,
        credential: RegistrationCredentialCheck,
    ): RegistrationRoute {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            registrationPool(hikariSettings, settings.url, settings.username, settings.password())
        return RegistrationRoute(credential, RegistrationRecordAppender(pool))
    }
}

internal fun registrationPool(
    hikariSettings: HikariConfig,
    url: String,
    username: String,
    password: String,
): HikariDataSource =
    HikariDataSource().apply {
        hikariSettings.copyStateTo(this)
        poolName = "registration"
        jdbcUrl = url
        this.username = username
        this.password = password
        initializationFailTimeout = -1
    }

@RestController
class RegistrationController(
    private val states: FlagStates,
    private val route: RegistrationRoute?,
) {
    @PostMapping(REGISTRATION_PATH)
    fun post(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        request: HttpServletRequest,
    ): ResponseEntity<String> {
        val flagOn = REGISTRATION_FLAG in states.onNames()
        val sandboxesOn = SANDBOXES_FLAG in states.onNames()
        val answer =
            route?.answer(flagOn, authorization, sandboxesOn) {
                request.inputStream.readNBytes(MAX_BYTES + 1)
            }
                ?: if (flagOn) {
                    unavailableAnswer(NOT_SET_UP_CAUSE, NOT_SET_UP_FIX)
                } else {
                    RegistrationAnswer(STATUS_NOT_FOUND)
                }
        return ResponseEntity.status(answer.status)
            .contentType(MediaType.APPLICATION_JSON)
            .body(answer.json)
    }
}
