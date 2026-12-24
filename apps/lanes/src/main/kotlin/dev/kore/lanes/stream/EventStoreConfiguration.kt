package dev.kore.lanes.stream

import dev.kore.lanes.flags.FlagSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class EventStoreConfiguration {
    @Bean
    fun eventStore(flags: FlagSource): EventStore = FlagGatedEventStore(flags, InMemoryEventStore())
}
