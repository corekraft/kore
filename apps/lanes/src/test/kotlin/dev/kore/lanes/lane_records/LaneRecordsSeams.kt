package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class LaneRecordsFlagOnSeam {
    var viewOn: Boolean = false

    @Bean
    @Primary
    fun laneRecordsFlagOn(): FlagSource = { flagName ->
        when (flagName) {
            "lanes-lane-records" -> true
            "lanes-view" -> viewOn
            else -> false
        }
    }
}
