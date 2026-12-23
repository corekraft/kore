package dev.kore.bff.registration

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.cockpit.MAX_BYTES
import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SessionStoreSettings
import jakarta.servlet.http.HttpServletRequest
import javax.sql.DataSource
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.JdbiException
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
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal const val REGISTRATION_FLAG = "undercurrent-registration"
internal const val REGISTRATION_PATH = "/api/registration/subjects"
private const val REGISTRATION_SOURCE = "registration"

private const val INSERT_SUBJECT =
    "INSERT INTO subject (subjectKey) VALUES (:subjectKey) ON CONFLICT (subjectKey) DO NOTHING"

private const val INSERT_REPORT =
    "INSERT INTO record (subjectKey, kind, body, schemaVersion, observedAt, source, sourceVersion) " +
        "VALUES (:subjectKey, :kind, CAST(:body AS JSONB), :schemaVersion, " +
        "CAST(:observedAt AS TIMESTAMPTZ), :source, :sourceVersion) " +
        "ON CONFLICT (subjectKey, source, sourceVersion, observedAt) DO NOTHING"

private val REGISTRATION_MAPPER = JsonMapper.builder().build()

class RegistrationRecordAppender(dataSource: DataSource) : RegistrationAppender {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    override fun append(report: JsonNode): AppendResult {
        val kind = report.get("kind").asString()
        val subjectKey = kind + ":" + report.get("product").asString()
        val schemaVersion = report.get("schemaVersion").asLong()
        return try {
            jdbi.useTransaction<RuntimeException> { handle ->
                handle.createUpdate(INSERT_SUBJECT).bind("subjectKey", subjectKey).execute()
                handle
                    .createUpdate(INSERT_REPORT)
                    .bind("subjectKey", subjectKey)
                    .bind("kind", kind)
                    .bind("body", REGISTRATION_MAPPER.writeValueAsString(report))
                    .bind("schemaVersion", schemaVersion)
                    .bind("observedAt", report.get("observedAt").asString())
                    .bind("source", REGISTRATION_SOURCE)
                    .bind("sourceVersion", schemaVersion.toString())
                    .execute()
            }
            AppendResult.Appended
        } catch (_: JdbiException) {
            AppendResult.Unavailable(REGISTRATION_DATABASE_DOWN)
        }
    }
}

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
            HikariDataSource().apply {
                hikariSettings.copyStateTo(this)
                poolName = "registration"
                jdbcUrl = settings.url
                username = settings.username
                password = settings.password()
            }
        return RegistrationRoute(credential, RegistrationRecordAppender(pool))
    }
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
        val body = request.inputStream.readNBytes(MAX_BYTES + 1)
        val answer =
            route?.answer(flagOn, authorization, body)
                ?: RegistrationAnswer(if (flagOn) 503 else 404)
        return ResponseEntity.status(answer.status)
            .contentType(MediaType.APPLICATION_JSON)
            .body(answer.json)
    }
}
