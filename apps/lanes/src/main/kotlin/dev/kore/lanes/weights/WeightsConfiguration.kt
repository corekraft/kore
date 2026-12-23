package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class WeightsConfiguration {
    @Bean
    fun weightStore(): WeightStore = InMemoryWeightStore()

    @Bean
    fun openClaimCounter(): OpenClaimCounter = ZeroOpenClaimCounter()

    @Bean
    fun weightBoard(store: WeightStore, claims: OpenClaimCounter, audit: AuditLog): WeightBoard =
        WeightBoard(store, claims, audit)
}
