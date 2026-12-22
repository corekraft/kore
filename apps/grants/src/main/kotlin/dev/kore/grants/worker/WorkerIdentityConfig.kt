package dev.kore.grants.worker

import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.util.UUID

@ConfigurationProperties(prefix = "grants.worker-identity")
data class WorkerIdentityApprovals(val approved: Map<String, SuborgApprovals> = emptyMap())

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["grants.worker-identity.enabled"], havingValue = "true")
@EnableConfigurationProperties(WorkerIdentityApprovals::class)
class WorkerIdentityConfig {
    private val logger = LoggerFactory.getLogger(WorkerIdentityService::class.java)

    @Bean
    fun workerIdentityService(clock: Clock, approvals: WorkerIdentityApprovals): WorkerIdentityService =
        WorkerIdentityService(
            clock = clock,
            approvals = approvals.approved,
            newId = { "wid-${UUID.randomUUID()}" },
            log = { line -> logger.info(line) },
        )
}
