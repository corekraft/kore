package dev.kore.lanes.queues

import dev.kore.lanes.LanesSettings
import dev.kore.lanes.github.GitHubPort
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(LanesSettings::class)
class QueuesConfiguration {
    @Bean
    fun queueStore(): QueueStore = InMemoryQueueStore()

    @Bean
    fun leafProducts(gitHubPort: GitHubPort): LeafProducts = GitHubLeafProducts(gitHubPort)

    @Bean
    fun envoyOf(settings: LanesSettings): EnvoyOf = EnvoyOf(settings.envoyOf)

    @Bean
    fun queueBoard(store: QueueStore, leafProducts: LeafProducts): QueueBoard =
        QueueBoard(store, leafProducts)

    @Bean
    fun queueOrder(board: QueueBoard): QueueOrder =
        object : QueueOrder {
            override fun orderedLeaves(product: String): List<Int> = board.readQueue(product).leaves
        }

    @Bean
    fun queueView(queueOrder: QueueOrder, gitHubPort: GitHubPort): QueueView =
        QueueView(queueOrder, gitHubPort)
}
