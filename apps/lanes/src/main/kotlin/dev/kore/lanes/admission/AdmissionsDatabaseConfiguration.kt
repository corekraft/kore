package dev.kore.lanes.admission

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty("spring.datasource.url")
class AdmissionsDatabaseConfiguration {
    @Bean
    @Primary
    fun databaseAdmissionStore(jdbc: JdbcTemplate): AdmissionStore = JdbcAdmissionStore(jdbc)
}
