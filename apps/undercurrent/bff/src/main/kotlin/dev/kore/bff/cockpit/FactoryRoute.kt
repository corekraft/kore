package dev.kore.bff.cockpit

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SessionStoreSettings
import jakarta.servlet.http.HttpServletRequest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val FACTORY_FLAG = "undercurrent.cockpit-factory"
internal const val FACTORY_PATH = "/api/cockpit/factory"
internal const val FACTORY_RATE_BUCKET = "cockpit-factory-post"

private const val FACTORY_MAX_BODY_BYTES = 16 * 1024
private val FACTORY_MAPPER_JSON = JsonMapper.builder().build()

data class FactoryPost(val json: JsonNode)

interface FactoryAppender {
    fun append(post: FactoryPost): AppendResult
}

class FactoryRoute(
    private val appender: FactoryAppender,
    private val rate: (String) -> RateDecision,
    private val textCheck: CockpitTextCheck = CockpitTextCheck({ emptySet() }),
) {
    fun admit(): RateDecision = rate(FACTORY_RATE_BUCKET)

    fun post(json: JsonNode): IngestResult {
        val errors = FactoryRecordCheck.check(json)
        val secrets = if (errors.isEmpty()) secretsOf(json) else emptyList()
        return when {
            errors.isNotEmpty() -> IngestResult.Invalid(errors)
            secrets.isNotEmpty() -> IngestResult.Redacted(secrets)
            else -> handOn(json)
        }
    }

    private fun secretsOf(json: JsonNode): List<String> =
        findSecrets(json).ifEmpty { textCheck.refusals("factory record", json) }

    private fun handOn(json: JsonNode): IngestResult =
        when (val result = appender.append(FactoryPost(json))) {
            AppendResult.Appended -> IngestResult.Appended
            is AppendResult.Refused -> IngestResult.Refused(result.reason)
            is AppendResult.Unavailable -> IngestResult.Unavailable(result.reason)
        }
}

@Configuration(proxyBeanMethods = false)
class CockpitFactoryConfiguration {
    @Bean fun factoryCredential(): FactoryCredential = FactoryCredential(factoryJwtDecoder())

    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun factoryRoute(
        environment: Environment,
        hikariSettings: HikariConfig,
        states: FlagStates,
    ): FactoryRoute {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "cockpit-factory"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
            }
        return FactoryRoute(
            FactoryRecordAppender(pool, states),
            RateLimit(pool)::admit,
            CockpitTextCheck(states::onNames),
        )
    }
}

@RestController
class CockpitFactoryController(
    private val credential: FactoryCredential,
    private val states: FlagStates,
    private val route: FactoryRoute?,
) {
    @PostMapping(FACTORY_PATH)
    fun post(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        request: HttpServletRequest,
    ): ResponseEntity<String> =
        when {
            FACTORY_FLAG !in states.onNames() -> {
                ResponseEntity.notFound().build()
            }

            !credential.accepts(authorization) -> {
                ResponseEntity.status(HttpStatus.UNAUTHORIZED).build()
            }

            route == null -> {
                ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build()
            }

            else -> {
                admitted(route, request)
            }
        }

    private fun admitted(
        route: FactoryRoute,
        request: HttpServletRequest,
    ): ResponseEntity<String> =
        when (runCatching { route.admit() }.getOrNull()) {
            null -> ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build()
            RateDecision.Refused -> ResponseEntity.status(RateDecision.Refused.HTTP_STATUS).build()
            RateDecision.Admitted -> handlePost(route, request)
        }

    private fun handlePost(
        route: FactoryRoute,
        request: HttpServletRequest,
    ): ResponseEntity<String> {
        val body = request.inputStream.readNBytes(FACTORY_MAX_BODY_BYTES + 1)
        if (body.size > FACTORY_MAX_BODY_BYTES) {
            return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE).build()
        }
        val json = runCatching { FACTORY_MAPPER_JSON.readTree(body) }.getOrNull()
        return if (json == null) {
            ResponseEntity.badRequest().build()
        } else {
            answerOf(route.post(json))
        }
    }

    private fun answerOf(result: IngestResult): ResponseEntity<String> =
        when (result) {
            is IngestResult.Invalid -> {
                pointers(result.errors)
            }

            is IngestResult.Redacted -> {
                pointers(result.pointers)
            }

            is IngestResult.Unavailable -> {
                ResponseEntity.status(result.httpStatus).body(result.reason)
            }

            else -> {
                ResponseEntity.status(result.httpStatus).build()
            }
        }

    private fun pointers(found: List<String>): ResponseEntity<String> =
        ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT)
            .contentType(MediaType.APPLICATION_JSON)
            .body(FACTORY_MAPPER_JSON.writeValueAsString(mapOf("pointers" to found)))
}
