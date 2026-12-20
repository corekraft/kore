package dev.kore.lanes.weights

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class WeightsFlagOnSeam {
    @Bean
    @Primary
    fun weightsFlagOn(): FlagSource = { flagName -> flagName == "lanes-weights" }
}
