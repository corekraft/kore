package dev.kore.lanes.admission

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AdmissionsConfiguration {
    @Bean
    fun admissionLedger(
        @Value("\${lanes.admission.node-cpu-millis:16000}") nodeCpuMillis: Int,
        @Value("\${lanes.admission.node-memory-mib:21280}") nodeMemoryMiB: Int,
    ): AdmissionLedger = AdmissionLedger(nodeCpuMillis, nodeMemoryMiB)
}
