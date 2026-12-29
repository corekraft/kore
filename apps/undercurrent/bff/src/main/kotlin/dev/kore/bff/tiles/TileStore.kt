package dev.kore.bff.tiles

import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.events.EventRepository
import dev.kore.bff.events.EventSettings
import org.springframework.context.annotation.Conditional
import org.springframework.stereotype.Component
import tools.jackson.databind.ObjectMapper

@Component
@Conditional(EventDatabaseCondition::class)
class TileStore(
    private val repository: EventRepository,
    private val settings: EventSettings,
    private val mapper: ObjectMapper,
) {
    fun append(tile: Tile): Long =
        repository.append(TILE_KIND, mapper.writeValueAsString(tile), settings.retention)
}
