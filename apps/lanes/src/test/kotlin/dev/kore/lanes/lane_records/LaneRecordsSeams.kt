package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class LaneRecordsFlagOnSeam {
    @Bean
    @Primary
    fun laneRecordsFlagOn(): FlagSource = { flagName -> flagName == "lanes-lane-records" }
}
