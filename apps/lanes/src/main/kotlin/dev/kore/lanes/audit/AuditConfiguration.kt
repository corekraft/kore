package dev.kore.lanes.audit

import java.time.Clock
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

fun auditStoreOf(jdbc: JdbcTemplate?): AuditStore = if (jdbc == null || jdbc.dataSource == null) InMemoryAuditStore() else PostgresAuditStore(jdbc)

@Configuration(proxyBeanMethods = false)
class AuditConfiguration {
    @Bean
    fun auditStore(jdbc: ObjectProvider<JdbcTemplate>): AuditStore = auditStoreOf(jdbc.getIfAvailable())

    @Bean
    fun auditLog(store: AuditStore): AuditLog = AuditLog(store, Clock.systemUTC())
}
