package dev.kore.bff.wayfinder

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.registration.RegistrationCredentialCheck
import dev.kore.bff.session.SessionStoreSettings
import jakarta.servlet.http.HttpServletRequest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val WAYFINDER_FLAG = "undercurrent.wayfinder-graph"
internal const val WAYFINDER_PATH = "/api/wayfinder/graph"
internal const val WAYFINDER_LANES_SUBJECT_SETTING = "undercurrent.wayfinder.lanes-subject"
private const val LANES_SUBJECT_ENV = "UNDERCURRENT_WAYFINDER_LANES_SUBJECT"
internal const val WAYFINDER_MAX_BYTES = 64 * 1024

private const val STATUS_ACCEPTED = 202
private const val STATUS_BAD_REQUEST = 400
private const val STATUS_UNAUTHORIZED = 401
private const val STATUS_FORBIDDEN = 403
private const val STATUS_NOT_FOUND = 404
private const val STATUS_PAYLOAD_TOO_LARGE = 413
private const val STATUS_UNPROCESSABLE = 422
private const val STATUS_UNAVAILABLE = 503
private const val DATABASE_NOT_SET_UP = "The records database is not set up for undercurrent."
private const val DATABASE_FIX =
    "Set spring.datasource.url, spring.datasource.username and spring.datasource.password, then send the graph again."
private val MAPPER = JsonMapper.builder().build()

data class GraphAnswer(
    val status: Int,
    val json: String = "",
)

class WayfinderGraphRoute(
    private val credential: RegistrationCredentialCheck,
    private val laneSubject: String?,
    private val put: (Long, String) -> PutResult,
) {
    fun answer(
        flagOn: Boolean,
        authorization: String?,
        body: () -> ByteArray,
    ): GraphAnswer =
        if (flagOn) {
            admit(authorization, body)
        } else {
            GraphAnswer(STATUS_NOT_FOUND)
        }

    private fun admit(
        authorization: String?,
        body: () -> ByteArray,
    ): GraphAnswer {
        val sender = credential.senderOf(authorization)
        return when {
            sender == null -> {
                refused(
                    STATUS_UNAUTHORIZED,
                    "The request has no bearer token that Undercurrent accepts.",
                    "Send the service account token of the subject that $LANES_SUBJECT_ENV " +
                        "names for Lanes, as a bearer token, with the audience undercurrent-registration.",
                )
            }

            laneSubject == null -> {
                refused(
                    STATUS_FORBIDDEN,
                    "No Lanes subject is set, so no lane graph is accepted.",
                    "Set $LANES_SUBJECT_ENV to the subject of the Lanes service account, such as " +
                        "system:serviceaccount:<namespace>:<name>, and list the same subject in " +
                        "UNDERCURRENT_REGISTRATION_SUBJECTS. Every graph is refused until then.",
                )
            }

            sender.subject != laneSubject -> {
                refused(
                    STATUS_FORBIDDEN,
                    "The subject of the token may not write the lane graph.",
                    "Send the graph with the token of the subject that $LANES_SUBJECT_ENV names " +
                        "for Lanes, which must also be listed in UNDERCURRENT_REGISTRATION_SUBJECTS.",
                )
            }

            else -> {
                size(body())
            }
        }
    }

    private fun size(bytes: ByteArray): GraphAnswer =
        if (bytes.size > WAYFINDER_MAX_BYTES) {
            refused(
                STATUS_PAYLOAD_TOO_LARGE,
                "The body is over 64 KiB.",
                "Send a graph of at most 64 KiB.",
            )
        } else {
            layout(parse(bytes))
        }

    private fun layout(json: JsonNode?): GraphAnswer {
        if (json == null) {
            return refused(
                STATUS_BAD_REQUEST,
                "The body is not JSON.",
                "Send one JSON object with the fields of the wayfinder graph layout.",
            )
        }
        val refusals = WayfinderGraphCheck.check(json)
        return if (refusals.isNotEmpty()) unprocessable(refusals) else write(json)
    }

    private fun write(json: JsonNode): GraphAnswer =
        when (val result = put(json.get("version").asLong(), MAPPER.writeValueAsString(json))) {
            is PutResult.Stored -> {
                GraphAnswer(STATUS_ACCEPTED, storedAnswer(true, result.version))
            }

            is PutResult.Kept -> {
                GraphAnswer(STATUS_ACCEPTED, storedAnswer(false, result.version))
            }

            is PutResult.Unavailable -> {
                refused(STATUS_UNAVAILABLE, result.reason, "Send the graph again in a minute.")
            }
        }

    private fun storedAnswer(
        stored: Boolean,
        version: Long,
    ): String = MAPPER.writeValueAsString(mapOf("stored" to stored, "version" to version))

    private fun refused(
        status: Int,
        cause: String,
        fix: String,
    ): GraphAnswer =
        GraphAnswer(status, MAPPER.writeValueAsString(mapOf("cause" to cause, "fix" to fix)))

    private fun unprocessable(refusals: List<GraphRefusal>): GraphAnswer =
        GraphAnswer(
            STATUS_UNPROCESSABLE,
            MAPPER.writeValueAsString(
                mapOf(
                    "cause" to
                        "The body breaks the wayfinder graph layout. Each refusal names its pointer and rule.",
                    "fix" to
                        "Change each refused field as its fix says, then send the graph again.",
                    "refusals" to
                        refusals.map {
                            mapOf("pointer" to it.pointer, "rule" to it.rule, "fix" to it.fix)
                        },
                )
            ),
        )

    private fun parse(bytes: ByteArray): JsonNode? =
        try {
            MAPPER.readTree(bytes).takeUnless { it.isMissingNode }
        } catch (_: JacksonException) {
            null
        }
}

@Configuration(proxyBeanMethods = false)
class WayfinderGraphConfiguration {
    @Bean
    @Conditional(EventDatabaseCondition::class)
    fun wayfinderGraphRoute(
        environment: Environment,
        hikariSettings: HikariConfig,
        credential: RegistrationCredentialCheck,
    ): WayfinderGraphRoute {
        val settings = SessionStoreSettings.from { environment.getProperty(it) }
        val pool =
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "wayfinder"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
                initializationFailTimeout = -1
            }
        return WayfinderGraphRoute(
            credential,
            environment.getProperty(WAYFINDER_LANES_SUBJECT_SETTING)?.takeIf { it.isNotBlank() },
            WayfinderGraphStore(pool)::put,
        )
    }
}

@RestController
class WayfinderGraphController(
    private val states: FlagStates,
    private val route: WayfinderGraphRoute?,
) {
    @PutMapping(WAYFINDER_PATH)
    fun put(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        request: HttpServletRequest,
    ): ResponseEntity<String> {
        val flagOn = WAYFINDER_FLAG in states.onNames()
        val answer =
            route?.answer(flagOn, authorization) {
                request.inputStream.readNBytes(WAYFINDER_MAX_BYTES + 1)
            }
                ?: if (flagOn) {
                    GraphAnswer(
                        STATUS_UNAVAILABLE,
                        MAPPER.writeValueAsString(
                            mapOf("cause" to DATABASE_NOT_SET_UP, "fix" to DATABASE_FIX)
                        ),
                    )
                } else {
                    GraphAnswer(STATUS_NOT_FOUND)
                }
        return ResponseEntity.status(answer.status)
            .contentType(MediaType.APPLICATION_JSON)
            .body(answer.json)
    }
}
