package dev.kore.lanes.queues

import dev.kore.lanes.LanesSettings
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.weights.LANES_WEIGHTS_FLAG
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(LanesSettings::class)
class QueuesConfiguration {
    @Bean
    fun queueStore(flags: FlagSource, jdbc: ObjectProvider<JdbcTemplate>): QueueStore =
        FlagGatedQueueStore(
            flagOn = { isOn(LANES_WEIGHTS_FLAG, flags) },
            memory = InMemoryQueueStore(),
            durable = jdbc.getIfAvailable()?.let { JdbcQueueStore(it) },
        )

    @Bean
    fun leafProducts(gitHubPort: GitHubPort): LeafProducts = GitHubLeafProducts(gitHubPort)

    @Bean
    fun envoyOf(settings: LanesSettings): EnvoyOf = EnvoyOf(settings.envoyOf)

    @Bean
    fun queueBoard(store: QueueStore, leafProducts: LeafProducts): QueueBoard =
        QueueBoard(store, leafProducts)

    @Bean
    fun queueView(queueOrder: QueueOrder, gitHubPort: GitHubPort): QueueView =
        QueueView(queueOrder, gitHubPort)
}
