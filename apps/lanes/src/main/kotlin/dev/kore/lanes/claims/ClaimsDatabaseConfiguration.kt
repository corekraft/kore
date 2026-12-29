package dev.kore.lanes.claims

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.lane_records.LaneRecordStore
import javax.sql.DataSource
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty("spring.datasource.url")
class ClaimsDatabaseConfiguration {
    @Bean
    fun claimsDataSource(
        @Value("\${spring.datasource.url}") url: String,
        @Value("\${spring.datasource.username:}") username: String,
        @Value("\${spring.datasource.password:}") password: String,
    ): DataSource {
        val config = HikariConfig()
        config.jdbcUrl = url
        config.username = username
        config.password = password
        return HikariDataSource(config)
    }

    @Bean
    fun claimsJdbc(dataSource: DataSource): JdbcTemplate = JdbcTemplate(dataSource)

    @Bean
    fun claimStore(jdbc: JdbcTemplate, flags: FlagSource): ClaimStore = ClaimStore(jdbc, flags)

    @Bean
    fun laneRecordStore(jdbc: JdbcTemplate, flags: FlagSource): LaneRecordStore = LaneRecordStore(jdbc, flags)
}
