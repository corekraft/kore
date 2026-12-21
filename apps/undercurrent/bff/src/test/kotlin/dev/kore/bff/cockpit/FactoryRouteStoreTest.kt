package dev.kore.bff.cockpit

import dev.kore.bff.PostgresForTests
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.io.File
import java.sql.DriverManager
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

private const val STORE_FLAGS =
    """{"undercurrent.cockpit-lanes":true,"undercurrent.cockpit-records":true}"""

private fun storedFactory(edit: ObjectNode.() -> Unit = {}): String =
    (JsonMapper.builder().build().readTree(File("../schema/fixtures/factory/factory-all-well.json"))
            as ObjectNode)
        .apply(edit)
        .toString()

class FactoryRouteStoreTest :
    DescribeSpec({
        describe("POST /api/cockpit/factory with the real appender") {
            it(
                "keeps one row for a valid post, none for the same post, and one that supersedes for a changed main.state"
            ) {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val states = FlagStates(readStateFile = { STORE_FLAGS })
                    val route =
                        FactoryRoute(FactoryRecordAppender(pool, states), RateLimit(pool)::admit)
                    val mvc =
                        MockMvcBuilders.standaloneSetup(
                                CockpitFactoryController(localLaneCheck(), states, route)
                            )
                            .build()

                    fun send(body: String): Int =
                        mvc.perform(
                                post("/api/cockpit/factory")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .header(HttpHeaders.AUTHORIZATION, "Bearer ${laneToken()}")
                                    .content(body)
                            )
                            .andReturn()
                            .response
                            .status

                    send(storedFactory()) shouldBe 202
                    send(storedFactory()) shouldBe 202
                    send(
                        storedFactory {
                            put("observedAt", "2026-12-21T19:30:00Z")
                            (get("main") as ObjectNode).apply {
                                put("state", "red")
                                put("checkedAt", "2026-12-21T19:29:30Z")
                            }
                        }
                    ) shouldBe 202
                }

                val rows =
                    DriverManager.getConnection(database.url, database.username, database.password)
                        .use { connection ->
                            connection.createStatement().use { statement ->
                                statement
                                    .executeQuery(
                                        "SELECT recordId, supersedesId, subjectKey, kind, body->'main'->>'state' " +
                                            "FROM record ORDER BY recordId"
                                    )
                                    .use { results ->
                                        buildList {
                                            while (results.next()) {
                                                add((1..5).map { results.getString(it) })
                                            }
                                        }
                                    }
                            }
                        }
                rows.size shouldBe 2
                rows.map { it.drop(2) } shouldBe
                    listOf(
                        listOf("factory:main", "factory", "green"),
                        listOf("factory:main", "factory", "red"),
                    )
                rows[0][1] shouldBe null
                rows[1][1] shouldBe rows[0][0]
            }
        }
    })
