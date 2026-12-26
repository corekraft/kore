package dev.kore.bff.tiles

import dev.kore.bff.events.EventRepository
import dev.kore.bff.events.EventSettings
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import tools.jackson.databind.json.JsonMapper

private const val STORED_TILE = """{"x":1,"y":2,"color":"#112233"}"""

class TileStoreTest :
    DescribeSpec({
        describe("the tile store") {
            it(
                "appends the tile as JSON under the tile kind, keeps the retention, and returns the sequence"
            ) {
                val repository = mockk<EventRepository>()
                every { repository.append(TILE_KIND, STORED_TILE, 10000L) } returns 7L
                val store =
                    TileStore(repository, EventSettings(10000L), JsonMapper.builder().build())

                store.append(Tile(x = 1, y = 2, color = "#112233")) shouldBe 7L

                verify(exactly = 1) { repository.append(TILE_KIND, STORED_TILE, 10000L) }
            }
        }
    })
