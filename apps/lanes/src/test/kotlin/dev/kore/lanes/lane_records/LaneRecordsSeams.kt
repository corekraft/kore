package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.JdbcTemplate

@TestConfiguration(proxyBeanMethods = false)
class LaneRecordsFlagOnSeam {
    @Bean
    @Primary
    fun laneRecordsFlagOn(): FlagSource = { flagName -> flagName == "lanes-lane-records" }
}

@TestConfiguration(proxyBeanMethods = false)
class LaneRecordsStoreSeam {
    @Bean
    fun laneRecordStore(jdbc: JdbcTemplate, flags: FlagSource): LaneRecordStore =
        LaneRecordStore(jdbc, flags)
}

@TestConfiguration(proxyBeanMethods = false)
class LaneRecordsDatabaseSeam {
    @Bean
    fun migratedJdbc(): JdbcTemplate = LaneRecordsDatabase.migratedJdbc()
}
