package dev.kore.grants.approvers

import dev.kore.grants.audit.AuditLog
import org.slf4j.LoggerFactory
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@ConfigurationProperties(prefix = "grants")
data class ProvidersSettings(
    val providers: Map<String, ProviderEntry> = emptyMap(),
)

data class ProviderEntry(
    val approvers: ProviderApprovers = ProviderApprovers(),
)

private val auditLogger = LoggerFactory.getLogger("dev.kore.grants.audit")

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(ProvidersSettings::class)
class ApproversConfig {
    @Bean
    fun approvers(settings: ProvidersSettings): Approvers =
        Approvers(settings.providers.mapValues { it.value.approvers })

    @Bean
    fun approvalRights(approvers: Approvers): ApprovalRights = ApprovalRights(approvers)

    @Bean
    fun auditLog(): AuditLog = AuditLog { line -> auditLogger.info(line) }
}
