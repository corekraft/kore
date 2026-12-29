package dev.kore.lanes.claims

import dev.kore.lanes.queues.QueueBoard
import dev.kore.lanes.queues.QueueBoardOrder
import dev.kore.lanes.queues.QueueOrder
import dev.kore.lanes.weights.LastGrantTimes
import dev.kore.lanes.weights.NoLastGrantTimes
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class NextClaimConfiguration {
    @Bean
    fun queueOrder(board: QueueBoard): QueueOrder = QueueBoardOrder(board)

    @Bean
    fun lastGrantTimes(): LastGrantTimes = NoLastGrantTimes()
}
