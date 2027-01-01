package dev.kore.lanes.stream

import dev.kore.lanes.flags.FlagSource
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class EventStoreConfiguration {
    @Bean
    fun eventStore(flags: FlagSource, jdbc: ObjectProvider<JdbcTemplate>): EventStore =
        FlagGatedEventStore(flags, eventStoreOf(jdbc.getIfAvailable()))
}
