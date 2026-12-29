package dev.kore.lanes.claims

import dev.kore.lanes.queues.EmptyQueueOrder
import dev.kore.lanes.queues.QueueOrder
import dev.kore.lanes.weights.LastGrantTimes
import dev.kore.lanes.weights.NoLastGrantTimes
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class NextClaimConfiguration {
    @Bean
    fun queueOrder(): QueueOrder = EmptyQueueOrder()

    @Bean
    fun lastGrantTimes(): LastGrantTimes = NoLastGrantTimes()
}
