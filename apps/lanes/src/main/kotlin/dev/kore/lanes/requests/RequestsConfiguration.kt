package dev.kore.lanes.requests

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class RequestsConfiguration {
    @Bean
    fun requestStore(): RequestStore = InMemoryRequestStore()

    @Bean
    fun digestHistory(): DigestHistory = EmptyDigestHistory()

    @Bean
    fun requestBook(store: RequestStore, history: DigestHistory): RequestBook = RequestBook(store, history)
}
