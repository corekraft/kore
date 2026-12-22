package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class AdmissionsFlagOnSeam {
    @Bean
    @Primary
    fun admissionsFlagOn(): FlagSource = { flagName -> flagName == "lanes-weights" }
}
