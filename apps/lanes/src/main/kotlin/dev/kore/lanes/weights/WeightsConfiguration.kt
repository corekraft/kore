package dev.kore.lanes.weights

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class WeightsConfiguration {
    @Bean
    fun weightStore(): WeightStore = InMemoryWeightStore()

    @Bean
    fun openClaimCounter(): OpenClaimCounter = ZeroOpenClaimCounter()

    @Bean
    fun completedKeyStore(): CompletedKeyStore = InMemoryCompletedKeyStore()

    @Bean
    fun weightBoard(store: WeightStore, claims: OpenClaimCounter, keys: CompletedKeyStore): WeightBoard =
        WeightBoard(store, claims, keys)
}
