package dev.kore.lanes.timeline

import dev.kore.lanes.flags.FlagSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class TimelineConfiguration {
    @Bean
    fun timelineStore(): TimelineStore = InMemoryTimelineStore()

    @Bean
    fun timelineLog(store: TimelineStore, flags: FlagSource): TimelineLog = TimelineLog(store, flags)
}
