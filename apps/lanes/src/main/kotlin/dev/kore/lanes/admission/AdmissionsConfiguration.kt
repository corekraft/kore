package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.weights.WeightStore
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AdmissionsConfiguration {
    @Bean
    fun admissionLedger(
        @Value("\${lanes.admission.node-cpu-millis:16000}") nodeCpuMillis: Int,
        @Value("\${lanes.admission.node-memory-mib:21280}") nodeMemoryMiB: Int,
        store: WeightStore,
        flags: FlagSource,
    ): AdmissionLedger = AdmissionLedger(
        nodeCpuMillis,
        nodeMemoryMiB,
        weights = { if (isOn(AdmissionsController.FLAG, flags)) store.currentWeights() else emptyMap() },
    )
}
