package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.queues.QueueBoard
import dev.kore.lanes.queues.QueueBoardOrder
import dev.kore.lanes.queues.QueueOrder
import dev.kore.lanes.weights.LANES_WEIGHTS_FLAG
import dev.kore.lanes.weights.FlagGatedLastGrantTimes
import dev.kore.lanes.weights.JdbcLastGrantTimes
import dev.kore.lanes.weights.LastGrantTimes
import dev.kore.lanes.weights.NoLastGrantTimes
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class NextClaimConfiguration {
    @Bean
    fun queueOrder(board: QueueBoard): QueueOrder = QueueBoardOrder(board)

    @Bean
    fun lastGrantTimes(flags: FlagSource, jdbc: ObjectProvider<JdbcTemplate>): LastGrantTimes =
        FlagGatedLastGrantTimes(
            flagOn = { isOn(LANES_WEIGHTS_FLAG, flags) },
            memory = NoLastGrantTimes(),
            durable = jdbc.getIfAvailable()?.let { JdbcLastGrantTimes(it) },
        )
}
