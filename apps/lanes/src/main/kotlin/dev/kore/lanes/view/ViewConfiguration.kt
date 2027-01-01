package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.requests.RequestBook
import dev.kore.lanes.timeline.TimelineStore
import dev.kore.lanes.weights.WeightBoard
import dev.kore.lanes.weights.WeightStore
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ViewConfiguration {
    @Bean
    fun productCatalog(store: WeightStore, flags: FlagSource): ProductCatalog = WeightStoreProductCatalog(store, flags)

    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun lineDrawing(source: RequestSource, clock: Clock): LineDrawing = LineDrawing(source, clock)

    @Bean
    fun productWeights(board: WeightBoard, flags: FlagSource): ProductWeights = WeightBoardProductWeights(board, flags)

    @Bean
    fun weightDrawing(weights: ProductWeights): WeightDrawing = WeightDrawing(weights)

    @Bean
    fun productPageDrawing(
        requests: RequestBook,
        timeline: TimelineStore,
        lines: LineDrawing,
        weights: WeightDrawing,
    ): ProductPageDrawing = ProductPageDrawing(requests, timeline, lines, weights)
}
