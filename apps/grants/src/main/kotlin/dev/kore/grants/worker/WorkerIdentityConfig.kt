package dev.kore.grants.worker

import dev.kore.grants.persistence.JdbiWorkerIdentityStore
import org.jdbi.v3.core.Jdbi
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.util.UUID
import javax.sql.DataSource

@ConfigurationProperties(prefix = "grants.worker-identity")
data class WorkerIdentitySettings(
    val approved: Map<String, SuborgApprovals> = emptyMap(),
    val issuingClients: Set<String> = emptySet(),
    val sandboxReadingClients: Set<String> = emptySet(),
    val callerTokens: CallerTokens = CallerTokens(),
)

data class CallerTokens(val issuer: String = "", val jwkSetUri: String = "")

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["grants.worker-identity.enabled"], havingValue = "true")
@EnableConfigurationProperties(WorkerIdentitySettings::class)
class WorkerIdentityConfig {
    private val logger = LoggerFactory.getLogger(WorkerIdentityService::class.java)

    @Bean
    fun workerIdentityStore(dataSource: DataSource): WorkerIdentityStore = JdbiWorkerIdentityStore(Jdbi.create(dataSource))

    @Bean
    fun workerCallers(settings: WorkerIdentitySettings): WorkerCallers {
        require(settings.callerTokens.issuer.isNotBlank()) {
            "Grants refuses to start: grants.worker-identity.enabled is true, but grants.worker-identity.caller-tokens.issuer " +
                "is empty. Set it to the issuer of the realm platform, so that Grants can check the tokens of its callers."
        }
        require(settings.callerTokens.jwkSetUri.isNotBlank()) {
            "Grants refuses to start: grants.worker-identity.enabled is true, but grants.worker-identity.caller-tokens.jwk-set-uri " +
                "is empty. Set it to the key set of the realm platform, so that Grants can check the signature of each token."
        }
        return WorkerCallers.of(settings.callerTokens.issuer, settings.callerTokens.jwkSetUri)
    }

    @Bean
    fun workerIdentityService(clock: Clock, settings: WorkerIdentitySettings, store: WorkerIdentityStore): WorkerIdentityService {
        val both = settings.sandboxReadingClients.intersect(settings.issuingClients).sorted()
        require(both.isEmpty()) {
            "Grants refuses to start: the client `${both.joinToString("`, `")}` is on both " +
                "grants.worker-identity.sandbox-reading-clients and grants.worker-identity.issuing-clients. " +
                "Remove it from one of the two lists, so that no client both reads and issues or revokes."
        }
        return WorkerIdentityService(
            clock = clock,
            approvals = { settings.approved },
            issuingClients = settings.issuingClients,
            newId = { "wid-${UUID.randomUUID()}" },
            log = { line -> logger.info(line) },
            generation = store.nextGeneration(),
            store = store,
            sandboxReadingClients = settings.sandboxReadingClients,
        )
    }
}
