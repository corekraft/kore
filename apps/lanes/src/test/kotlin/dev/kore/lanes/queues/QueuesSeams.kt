package dev.kore.lanes.queues

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class QueuesFlagOnSeam {
    @Bean
    @Primary
    fun queuesFlagOn(): FlagSource = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" }
}

@TestConfiguration(proxyBeanMethods = false)
class QueueLeafProductsSeam {
    @Bean
    @Primary
    fun queueLeafProducts(): LeafProducts = LeafProducts { leaf ->
        if (leaf == 21) LeafProduct.Labelled("beta") else LeafProduct.NoLabel
    }
}
