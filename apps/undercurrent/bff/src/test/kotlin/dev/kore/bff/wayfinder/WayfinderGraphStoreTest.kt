package dev.kore.bff.wayfinder

import dev.kore.bff.PostgresForTests
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import java.sql.SQLTransientConnectionException
import javax.sql.DataSource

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
                val unreachable = mockk<DataSource>()
                every { unreachable.connection } throws
                    SQLTransientConnectionException("The connection timed out.", "08001")

                WayfinderGraphStore(unreachable).put(5, GRAPH_5) shouldBe
                    PutResult.Unavailable(WAYFINDER_DATABASE_DOWN)
            }
        }
    })
