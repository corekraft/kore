package dev.kore.bff.wayfinder

import dev.kore.bff.PostgresForTests
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

class WayfinderGraphStoreTest :
    DescribeSpec({
        describe("the store of the lane graph") {
            it("keeps version 5 when version 4 arrives after it") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)

                    store.put(5, """{"version":5}""") shouldBe PutResult.Stored(5)
                    store.put(4, """{"version":4}""") shouldBe PutResult.Kept(5)
                    store.newest() shouldBe StoredGraph(5, """{"version":5}""")
                }
            }
        }
    })
