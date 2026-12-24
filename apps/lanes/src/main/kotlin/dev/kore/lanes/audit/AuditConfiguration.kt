package dev.kore.lanes.audit

import java.time.Clock
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AuditConfiguration {
    @Bean
    fun auditStore(): AuditStore = InMemoryAuditStore()

    @Bean
    fun auditLog(store: AuditStore): AuditLog = AuditLog(store, Clock.systemUTC())
}
