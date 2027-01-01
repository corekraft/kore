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
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtClaimNames
import org.springframework.security.oauth2.jwt.JwtClaimValidator
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val LANE_FLAG = "undercurrent.cockpit-lanes"
internal const val LANE_LIMITS_FLAG = "undercurrent.cockpit-lane-limits"
internal const val LANE_PATH = "/api/cockpit/lanes"
internal const val LANE_RATE_BUCKET = "cockpit-lane-post"
const val LANE_JOB_WORKFLOW_REF =
    "corekraft/kore/.github/workflows/cockpit-lane-post.yml@refs/heads/main"

private const val BEARER = "Bearer "
private const val JOB_WORKFLOW_REF_CLAIM = "job_workflow_ref"
private const val REPOSITORY_CLAIM = "repository"

class LaneCredentialCheck(private val decoder: JwtDecoder) {
    fun accepts(authorization: String?): Boolean =
        authorization != null &&
            authorization.startsWith(BEARER, ignoreCase = true) &&
            runCatching { decoder.decode(authorization.substring(BEARER.length)) }.isSuccess
}

internal fun laneValidator(): OAuth2TokenValidator<Jwt> =
    DelegatingOAuth2TokenValidator<Jwt>(
        JwtValidators.createDefaultWithIssuer(PUBLISHER_ISSUER),
        JwtClaimValidator<List<String>>(JwtClaimNames.AUD) { it.contains(PUBLISHER_AUDIENCE) },
        JwtClaimValidator<String>(REPOSITORY_CLAIM) { it == PUBLISHER_REPOSITORY },
        JwtClaimValidator<String>(JOB_WORKFLOW_REF_CLAIM) { it == LANE_JOB_WORKFLOW_REF },
    )

internal fun laneJwtDecoder(jwkSetUri: String = PUBLISHER_JWKS): JwtDecoder =
    NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build().apply { setJwtValidator(laneValidator()) }

data class LanePost(val json: JsonNode)

interface LaneAppender {
    fun append(post: LanePost): AppendResult
}

class LaneRoute(
    private val appender: LaneAppender,
    private val rate: (String) -> RateDecision,
    private val textCheck: CockpitTextCheck = CockpitTextCheck({ emptySet() }),
    private val limitsOn: () -> Boolean = { false },
) {
    fun admit(): RateDecision = rate(LANE_RATE_BUCKET)

    fun post(json: JsonNode): IngestResult {
        val limits = limitsOn()
        val errors = LaneRecordCheck.check(json, textCheck.isOn(), limits)
        val name = if (errors.isEmpty()) json.get("name").stringValue() else ""
        return when {
            errors.isNotEmpty() &&
                limits &&
                errors == listOf("") &&
                recordBytes(json) > LANE_RECORD_MAX_BYTES -> {
                IngestResult.Invalid(errors, laneRecordSizeFix)
            }

            errors.isNotEmpty() -> {
                IngestResult.Invalid(errors)
            }

            limits && name !in ALLOWED_LANE_NAMES -> {
                IngestResult.Invalid(listOf("/name"), laneNamesFix)
            }

            else -> {
                textCheck.redactionOf("lane $name", json) ?: handOn(json)
            }
        }
    }

    private fun recordBytes(json: JsonNode): Int = json.toString().toByteArray(Charsets.UTF_8).size

    private fun handOn(json: JsonNode): IngestResult =
        when (val result = appender.append(LanePost(json))) {
            AppendResult.Appended -> IngestResult.Appended
            is AppendResult.Refused -> IngestResult.Refused(result.reason)
            is AppendResult.Unavailable -> IngestResult.Unavailable(result.reason)
        }
}

@Configuration(proxyBeanMethods = false)
class CockpitLaneConfiguration {
    @Bean fun laneCredentialCheck(): LaneCredentialCheck = LaneCredentialCheck(laneJwtDecoder())

    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun laneRoute(
        environment: Environment,
        hikariSettings: HikariConfig,
        states: FlagStates,
    ): LaneRoute {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "cockpit-lanes"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
            }
        return LaneRoute(
            LaneRecordAppender(pool, states),
            RateLimit(pool)::admit,
            CockpitTextCheck(states::onNames),
        ) {
            LANE_LIMITS_FLAG in states.onNames()
        }
    }
}

private const val LANE_MAX_BODY_BYTES = 16 * 1024
private val LANE_MAPPER_JSON = JsonMapper.builder().build()

@RestController
class CockpitLaneController(
    private val credential: LaneCredentialCheck,
    private val states: FlagStates,
    private val route: LaneRoute?,
) {
    @PostMapping(LANE_PATH)
    fun post(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        request: HttpServletRequest,
    ): ResponseEntity<String> =
        when {
            LANE_FLAG !in states.onNames() -> {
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
        route: LaneRoute,
        request: HttpServletRequest,
    ): ResponseEntity<String> =
        when (runCatching { route.admit() }.getOrNull()) {
            null -> ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build()
            RateDecision.Refused -> ResponseEntity.status(RateDecision.Refused.HTTP_STATUS).build()
            RateDecision.Admitted -> handlePost(route, request)
        }

    private fun handlePost(
        route: LaneRoute,
        request: HttpServletRequest,
    ): ResponseEntity<String> {
        val body = request.inputStream.readNBytes(LANE_MAX_BODY_BYTES + 1)
        if (body.size > LANE_MAX_BODY_BYTES) {
            return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE).build()
        }
        val json = runCatching { LANE_MAPPER_JSON.readTree(body) }.getOrNull()
        return if (json == null) {
            ResponseEntity.badRequest().build()
        } else {
            answerOf(route.post(json))
        }
    }

    private fun answerOf(result: IngestResult): ResponseEntity<String> =
        when (result) {
            is IngestResult.Invalid -> {
                pointers(result.errors, result.fix)
            }

            is IngestResult.Redacted -> {
                pointers(result.pointers, result.fix)
            }

            is IngestResult.Unavailable -> {
                ResponseEntity.status(result.httpStatus).body(result.reason)
            }

            else -> {
                ResponseEntity.status(result.httpStatus).build()
            }
        }

    private fun pointers(
        found: List<String>,
        fix: String? = null,
    ): ResponseEntity<String> {
        val answer = listOfNotNull("pointers" to found, fix?.let { "fix" to it }).toMap()
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT)
            .contentType(MediaType.APPLICATION_JSON)
            .body(LANE_MAPPER_JSON.writeValueAsString(answer))
    }
}
