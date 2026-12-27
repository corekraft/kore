package dev.kore.lanes.requests

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class RequestsFlagOnSeam {
    @Bean
    @Primary
    fun requestsFlagOn(): FlagSource = { flagName -> flagName == "lanes-requests" }
}
