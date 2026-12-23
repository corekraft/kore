package dev.kore.lanes.view

import dev.kore.lanes.weights.WeightStore
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ViewConfiguration {
    @Bean
    fun productCatalog(store: WeightStore): ProductCatalog = WeightStoreProductCatalog(store)
}
