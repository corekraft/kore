package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import javax.sql.DataSource
import org.flywaydb.core.Flyway
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty("lanes.database.url")
class ClaimsDatabaseConfiguration {
    @Bean
    fun claimsDataSource(
        @Value("\${lanes.database.url}") url: String,
        @Value("\${lanes.database.username:}") username: String,
        @Value("\${lanes.database.password:}") password: String,
    ): DataSource = DriverManagerDataSource(url, username, password)

    @Bean
    fun claimsJdbc(dataSource: DataSource): JdbcTemplate {
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate()
        return JdbcTemplate(dataSource)
    }

    @Bean
    fun claimStore(jdbc: JdbcTemplate, flags: FlagSource): ClaimStore = ClaimStore(jdbc, flags)
}
