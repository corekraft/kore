package dev.kore.lanes.spend

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class SpendFlagOnSeam {
    @Bean
    @Primary
    fun spendFlagOn(): FlagSource = { flagName -> flagName == "lanes-spend" || flagName == "lanes-requests" }
}
