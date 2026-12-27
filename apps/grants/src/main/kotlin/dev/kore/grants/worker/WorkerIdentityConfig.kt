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
data class WorkerIdentityApprovals(val approved: Map<String, SuborgApprovals> = emptyMap())

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["grants.worker-identity.enabled"], havingValue = "true")
@EnableConfigurationProperties(WorkerIdentityApprovals::class)
class WorkerIdentityConfig {
    private val logger = LoggerFactory.getLogger(WorkerIdentityService::class.java)

    init {
        throw IllegalStateException(
            "Grants refuses to start: grants.worker-identity.enabled is true, but the worker identity routes do not " +
                "authenticate the caller yet, so any caller could issue or revoke an identity. Set " +
                "grants.worker-identity.enabled to false. This refusal ends with [the worker identity routes authenticate " +
                "the caller](https://github.com/corekraft/kore/issues/8504). The identities live in the database that " +
                "[worker identities and revocations stay in the Grants database](https://github.com/corekraft/kore/issues/8376) " +
                "adds.",
        )
    }

    @Bean
    fun workerIdentityStore(dataSource: DataSource): WorkerIdentityStore = JdbiWorkerIdentityStore(Jdbi.create(dataSource))

    @Bean
    fun workerIdentityService(clock: Clock, approvals: WorkerIdentityApprovals, store: WorkerIdentityStore): WorkerIdentityService =
        WorkerIdentityService(
            clock = clock,
            approvals = approvals.approved,
            newId = { "wid-${UUID.randomUUID()}" },
            log = { line -> logger.info(line) },
            store = store,
        )
}
