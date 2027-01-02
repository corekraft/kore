package dev.kore.bff.wayfinder

import com.zaxxer.hikari.HikariDataSource
import dev.kore.bff.PostgresForTests
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

private const val GRAPH_5 = """{"version":5}"""

class WayfinderGraphStoreTest :
    DescribeSpec({
        describe("the store of the lane graph") {
            it("keeps version 5 when version 4 arrives after it") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)

                    store.put(5, GRAPH_5) shouldBe PutResult.Stored(5)
                    store.put(4, """{"version":4}""") shouldBe PutResult.Kept(5)
                    store.newest() shouldBe StoredGraph(5, GRAPH_5)
                }
            }

            it("has no effect when the same version is sent twice") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)

                    store.put(5, GRAPH_5) shouldBe PutResult.Stored(5)
                    store.put(5, GRAPH_5) shouldBe PutResult.Kept(5)
                    store.newest() shouldBe StoredGraph(5, GRAPH_5)
                }
            }

            it("answers the database-down result when no connection can be made") {
                val unreachable =
                    HikariDataSource().apply {
                        jdbcUrl = "jdbc:postgresql://127.0.0.1:1/bff"
                        username = "unused"
                        password = "unused"
                        connectionTimeout = 250
                        initializationFailTimeout = -1
                    }

                WayfinderGraphStore(unreachable).put(5, GRAPH_5) shouldBe
                    PutResult.Unavailable(WAYFINDER_DATABASE_DOWN)
                unreachable.close()
            }
        }
    })
