package dev.kore.lanes.view

import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.weights.WeightStore
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ViewConfiguration {
    @Bean
    fun productCatalog(store: WeightStore): ProductCatalog = WeightStoreProductCatalog(store)

    @Bean
    fun requestSource(): RequestSource = NoRequests

    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun lineDrawing(source: RequestSource, clock: Clock): LineDrawing = LineDrawing(source, clock)

    @Bean
    fun timelineSource(): TimelineSource = NoTimeline

    @Bean
    fun productPageDrawing(source: RequestSource, timeline: TimelineSource, lines: LineDrawing): ProductPageDrawing =
        ProductPageDrawing(source, timeline, lines)
}
