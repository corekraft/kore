package dev.kore.lanes.spend

import dev.kore.lanes.requests.RequestBook
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class SpendConfiguration {
    @Bean
    fun spendStore(): SpendStore = InMemorySpendStore()

    @Bean
    fun spendBook(store: SpendStore, requests: RequestBook): SpendBook = SpendBook(store, requests)
}
