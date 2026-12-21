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

private const val LANE_KEY = "lane:agent-runtime"
private const val FIRST_POSTED = "2026-12-21T16:30:00Z"
private const val LATER_POSTED = "2026-12-21T17:30:00Z"
private val RECORDS_ON_FOR_LANES = """{"$RECORDS_FLAG":true}"""
private val RECORDS_OFF_FOR_LANES = """{"$RECORDS_FLAG":false}"""

private fun laneBody(): ObjectNode =
    ObjectMapper().readTree(File("../schema/fixtures/lanes/lane-agent-runtime.json")) as ObjectNode

private fun laneAppender(
    pool: DataSource,
    flags: String = RECORDS_ON_FOR_LANES,
    at: () -> Instant = { Instant.parse(FIRST_POSTED) },
): LaneRecordAppender = LaneRecordAppender(pool, FlagStates(readStateFile = { flags }), at)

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

private fun TestDatabase.laneRecordCount(): Long =
    select("SELECT COUNT(*) FROM record")[0][0]!!.toLong()

class LaneRecordAppenderTest :
    DescribeSpec({
        describe("LaneRecordAppender") {
            it(
                "appends one record of kind lane, with the subject key lane:<name> and the source cockpit-lane"
            ) {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    laneAppender(pool).append(LanePost(laneBody())) shouldBe AppendResult.Appended
                }

                database.select(
                    "SELECT subjectKey, kind, source, supersedesId FROM record"
                ) shouldBe listOf(listOf(LANE_KEY, "lane", "cockpit-lane", null))
            }

            it("appends nothing when the same post comes again") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = laneAppender(pool)
                    appender.append(LanePost(laneBody()))
                    appender.append(LanePost(laneBody()))
                }

                database.laneRecordCount() shouldBe 1
            }

            it("appends nothing when only observedAt and lastActivityAt change") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = laneAppender(pool)
                    appender.append(LanePost(laneBody()))
                    appender.append(
                        LanePost(
                            laneBody().apply {
                                put("observedAt", LATER_POSTED)
                                put("lastActivityAt", LATER_POSTED)
                            }
                        )
                    )
                }

                database.laneRecordCount() shouldBe 1
            }

            it("appends one record that supersedes the first when now changes") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = laneAppender(pool)
                    appender.append(LanePost(laneBody()))
                    appender.append(
                        LanePost(
                            laneBody().apply {
                                put("observedAt", LATER_POSTED)
                                put("now", "Waiting for the review of the lane route")
                            }
                        )
                    )
                }

                database.select(
                    "SELECT recordId, supersedesId, body->>'now' FROM record ORDER BY recordId"
                ) shouldBe
                    database
                        .select("SELECT recordId FROM record ORDER BY recordId")
                        .map { it[0] }
                        .let { ids ->
                            listOf(
                                listOf(ids[0], null, laneBody().get("now").asString()),
                                listOf(ids[1], ids[0], "Waiting for the review of the lane route"),
                            )
                        }
            }

            it("keeps the lanes apart: a second lane gets its own subject and its own record") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = laneAppender(pool)
                    appender.append(LanePost(laneBody()))
                    appender.append(LanePost(laneBody().apply { put("name", "undercurrent-lead") }))
                }

                database.select("SELECT subjectKey FROM record ORDER BY subjectKey") shouldBe
                    listOf(listOf(LANE_KEY), listOf("lane:undercurrent-lead"))
            }

            it(
                "moves the heartbeat row of the lane to the time of each post, even when no record changes"
            ) {
                val database = PostgresForTests.migratedDatabase()
                var postedAt = Instant.parse(FIRST_POSTED)

                withPool(database) { pool ->
                    val appender = laneAppender(pool) { postedAt }
                    appender.append(LanePost(laneBody()))
                    postedAt = Instant.parse(LATER_POSTED)
                    appender.append(LanePost(laneBody()))
                }

                database.select(
                    "SELECT source, EXTRACT(EPOCH FROM lastPostAt)::BIGINT FROM heartbeat"
                ) shouldBe
                    listOf(
                        listOf(
                            "lane:agent-runtime",
                            Instant.parse(LATER_POSTED).epochSecond.toString(),
                        )
                    )
            }

            it("writes no heartbeat row for the snapshot source") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool -> laneAppender(pool).append(LanePost(laneBody())) }

                database.select("SELECT COUNT(*) FROM heartbeat WHERE source = 'cockpit'") shouldBe
                    listOf(listOf("0"))
            }

            it("is unavailable and stores nothing when the records flag is off") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    laneAppender(pool, RECORDS_OFF_FOR_LANES)
                        .append(LanePost(laneBody()))
                        .shouldBeInstanceOf<AppendResult.Unavailable>()
                }

                database.laneRecordCount() shouldBe 0
                database.select("SELECT COUNT(*) FROM heartbeat") shouldBe listOf(listOf("0"))
            }

            it("is unavailable, with no detail of the failure, when the database is down") {
                val database = PostgresForTests.migratedDatabase()
                val closed = withPool(database) { it }

                val result = laneAppender(closed).append(LanePost(laneBody()))

                result.shouldBeInstanceOf<AppendResult.Unavailable>()
                result.reason shouldBe LANE_DATABASE_DOWN
            }
        }
    })
