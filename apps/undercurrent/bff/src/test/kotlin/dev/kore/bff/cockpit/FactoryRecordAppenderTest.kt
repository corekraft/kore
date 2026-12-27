package dev.kore.bff.cockpit

import dev.kore.bff.PostgresForTests
import dev.kore.bff.TestDatabase
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import java.io.File
import java.sql.DriverManager
import java.time.Instant
import javax.sql.DataSource
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private const val FACTORY_KEY = "factory:main"
private const val FIRST_FACTORY_POST = "2026-12-21T16:30:00Z"
private const val LATER_FACTORY_POST = "2026-12-21T17:30:00Z"
private val RECORDS_ON_FOR_FACTORY = """{"$RECORDS_FLAG":true}"""
private val RECORDS_OFF_FOR_FACTORY = """{"$RECORDS_FLAG":false}"""

private fun factoryBody(): ObjectNode =
    ObjectMapper().readTree(File("../schema/fixtures/factory/factory-all-well.json")) as ObjectNode

private fun ObjectNode.mainSection(): ObjectNode = get("main") as ObjectNode

private fun factoryAppender(
    pool: DataSource,
    flags: String = RECORDS_ON_FOR_FACTORY,
    at: () -> Instant = { Instant.parse(FIRST_FACTORY_POST) },
): FactoryRecordAppender = FactoryRecordAppender(pool, FlagStates(readStateFile = { flags }), at)

private fun TestDatabase.select(sql: String): List<List<String?>> =
    DriverManager.getConnection(url, username, password).use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(sql).use { results ->
                buildList {
                    while (results.next()) {
                        add((1..results.metaData.columnCount).map { results.getString(it) })
                    }
                }
            }
        }
    }

private fun TestDatabase.factoryRecordCount(): Long =
    select("SELECT COUNT(*) FROM record")[0][0]!!.toLong()

class FactoryRecordAppenderTest :
    DescribeSpec({
        describe("FactoryRecordAppender") {
            it(
                "appends one record of kind factory, with the subject key factory:main and the source cockpit-factory"
            ) {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    factoryAppender(pool).append(FactoryPost(factoryBody())) shouldBe
                        AppendResult.Appended
                }

                database.select(
                    "SELECT subjectKey, kind, source, supersedesId FROM record"
                ) shouldBe listOf(listOf(FACTORY_KEY, "factory", "cockpit-factory", null))
            }

            it("appends nothing when the same post comes again") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = factoryAppender(pool)
                    appender.append(FactoryPost(factoryBody()))
                    appender.append(FactoryPost(factoryBody()))
                }

                database.factoryRecordCount() shouldBe 1
            }

            it("appends nothing when only observedAt and checkedAt change") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = factoryAppender(pool)
                    appender.append(FactoryPost(factoryBody()))
                    appender.append(
                        FactoryPost(
                            factoryBody().apply {
                                put("observedAt", LATER_FACTORY_POST)
                                mainSection().put("checkedAt", LATER_FACTORY_POST)
                            }
                        )
                    )
                }

                database.factoryRecordCount() shouldBe 1
            }

            it("appends one record that supersedes the first when main.state changes") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = factoryAppender(pool)
                    appender.append(FactoryPost(factoryBody()))
                    appender.append(
                        FactoryPost(
                            factoryBody().apply {
                                put("observedAt", LATER_FACTORY_POST)
                                mainSection().put("state", "red")
                            }
                        )
                    )
                }

                val ids =
                    database.select("SELECT recordId FROM record ORDER BY recordId").map { it[0] }
                database.select(
                    "SELECT recordId, supersedesId, body->'main'->>'state' FROM record ORDER BY recordId"
                ) shouldBe listOf(listOf(ids[0], null, "green"), listOf(ids[1], ids[0], "red"))
            }

            it("appends one record when a field outside the two times changes") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = factoryAppender(pool)
                    appender.append(FactoryPost(factoryBody()))
                    appender.append(
                        FactoryPost(
                            factoryBody().apply {
                                put("observedAt", LATER_FACTORY_POST)
                                put("release", "0.83.0 on prod")
                            }
                        )
                    )
                }

                database.factoryRecordCount() shouldBe 2
            }

            it(
                "moves the heartbeat row of the factory to the time of each post, even when no record changes"
            ) {
                val database = PostgresForTests.migratedDatabase()
                var postedAt = Instant.parse(FIRST_FACTORY_POST)

                withPool(database) { pool ->
                    val appender = factoryAppender(pool) { postedAt }
                    appender.append(FactoryPost(factoryBody()))
                    postedAt = Instant.parse(LATER_FACTORY_POST)
                    appender.append(FactoryPost(factoryBody()))
                }

                database.select(
                    "SELECT source, EXTRACT(EPOCH FROM lastPostAt)::BIGINT FROM heartbeat"
                ) shouldBe
                    listOf(
                        listOf(
                            FACTORY_KEY,
                            Instant.parse(LATER_FACTORY_POST).epochSecond.toString(),
                        )
                    )
            }

            it("keeps the factory apart from a lane with the same record text") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    factoryAppender(pool).append(FactoryPost(factoryBody()))
                    LaneRecordAppender(pool, FlagStates(readStateFile = { RECORDS_ON_FOR_FACTORY }))
                        .append(
                            LanePost(
                                ObjectMapper()
                                    .readTree(
                                        File("../schema/fixtures/lanes/lane-agent-runtime.json")
                                    )
                            )
                        )
                }

                database.select("SELECT subjectKey FROM record ORDER BY subjectKey") shouldBe
                    listOf(listOf(FACTORY_KEY), listOf("lane:agent-runtime"))
            }

            it("is unavailable and stores nothing when the records flag is off") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    factoryAppender(pool, RECORDS_OFF_FOR_FACTORY)
                        .append(FactoryPost(factoryBody()))
                        .shouldBeInstanceOf<AppendResult.Unavailable>()
                }

                database.factoryRecordCount() shouldBe 0
                database.select("SELECT COUNT(*) FROM heartbeat") shouldBe listOf(listOf("0"))
            }

            it("is unavailable, with no detail of the failure, when the database is down") {
                val database = PostgresForTests.migratedDatabase()
                val closed = withPool(database) { it }

                val result = factoryAppender(closed).append(FactoryPost(factoryBody()))

                result.shouldBeInstanceOf<AppendResult.Unavailable>()
                result.reason shouldBe FACTORY_DATABASE_DOWN
            }
        }
    })
