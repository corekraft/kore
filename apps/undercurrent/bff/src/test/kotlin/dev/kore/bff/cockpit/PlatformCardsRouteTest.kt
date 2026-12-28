package dev.kore.bff.cockpit

import dev.kore.bff.PostgresForTests
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.ints.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import java.io.File
import java.time.Instant
import java.util.Locale
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

private const val ROUTE = "/api/cockpit/snapshot"
private const val ENV = "kore-nonprod"
private const val OBSERVED = "2026-12-16T10:00:00Z"
private const val POSTED = "2026-12-16T12:05:00Z"
private const val LATER = "2026-12-16T12:30:00Z"
private const val CLOCK_NOW = "2026-12-16T12:30:00Z"
private const val COMMIT_CARD = "Platform as declared at commit d4e9e2cc"
private const val COMMIT_LINE = "$COMMIT_CARD, read 12-16 12:05Z"
private const val THREE_HOURS_BEFORE = "2026-12-16T09:05:00Z"
private const val BYTE_CAP = 65_536
private const val CARDS_AND_SNAPSHOT =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-platform-cards":true}"""
private const val SNAPSHOT_ONLY = """{"undercurrent.cockpit-snapshot":true}"""
private const val CARDS_AND_LANES =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-platform-cards":true,""" +
        """"undercurrent.cockpit-lanes":true}"""
private const val CARDS_LANES_AND_LANE_SUBJECTS =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-platform-cards":true,""" +
        """"undercurrent.cockpit-lanes":true,"undercurrent.cockpit-lane-subjects":true}"""
private const val RECORDS_AND_CARDS =
    """{"undercurrent.cockpit-records":true,"undercurrent.cockpit-platform-cards":true}"""
private const val FEATURE =
    """{"name":"new-search","group":null,"cells":{"$ENV":{"cell":"off","since":null,"reason":null}},""" +
        """"subjectKey":"flagger:flag:new-search","lastChange":null,"aliases":[]}"""
private val MAPPER = ObjectMapper()

private val PLAN_RECORD =
    LatestRecord(
        4,
        "undercurrent:plan:infra/plans/24-undercurrent-cockpit.md",
        "plan",
        MAPPER.readTree(
            """{"service":"undercurrent","purpose":"ship",""" +
                """"source":{"file":"infra/plans/24-undercurrent-cockpit.md","version":"1"},""" +
                """"stepKeys":[]}"""
        ),
        Instant.parse(OBSERVED),
    )

private class CardsView(
    private val records: List<LatestRecord>,
    private val lastPostAt: Instant? = Instant.parse(POSTED),
) : LatestView {
    override fun read(): Latest = Latest(records, lastPostAt)
}

private fun storedCard(
    name: String,
    timed: Boolean = false,
): String {
    val marker = if (timed) """"lineTime":true,""" else ""
    return """{"name":"$name",$marker"ideas":[],"features":[$FEATURE],""" +
        """"uptime":{"$ENV":{"state":"unknown","lastRecord":null,"strip":[],"worstDay":null,"deploys":null}}}"""
}

private fun storedCardWithOldUptime(name: String): String =
    """{"name":"$name","ideas":[],"features":[$FEATURE],""" +
        """"uptime":{"$ENV":{"state":"unknown","lastRecord":null,"strip":[],"worstDay":null,""" +
        """"deploys":null,"asOf":"$THREE_HOURS_BEFORE"}}}"""

private fun postedCardWithOldUptime(name: String): String =
    """{"name":"$name","ideas":[],"features":[{"name":"new-search","group":null,""" +
        """"cells":{"$ENV":{"cell":"off","since":null,"reason":null}},""" +
        """"subjectKey":"flagger:flag:new-search","lastChange":null,"aliases":[],""" +
        """"asOf":"$OBSERVED"}],"uptime":{"$ENV":{"state":"unknown","lastRecord":null,""" +
        """"strip":[],"worstDay":null,"deploys":null,"asOf":"$THREE_HOURS_BEFORE"}}}"""

private fun cardsRecord(vararg cards: String): LatestRecord =
    LatestRecord(
        5,
        PLATFORM_CARDS_KEY,
        "platformcards",
        MAPPER.readTree("""{"cards":[${cards.joinToString(",")}]}"""),
        Instant.parse(OBSERVED),
    )

private fun laneRecord(
    id: Long,
    name: String,
    size: Int,
): LatestRecord {
    val body =
        (MAPPER.readTree(File("../schema/fixtures/lanes/lane-agent-runtime.json").readText())
                as ObjectNode)
            .put("name", name)
            .put("padding", "")
    val empty = MAPPER.writeValueAsBytes(body).size
    body.put("padding", "x".repeat(size - empty))
    return LatestRecord(id, "lane:$name", "lane", body, Instant.parse(OBSERVED))
}

private fun storedLaneSubject(
    id: Long,
    product: String,
): LatestRecord {
    val body =
        (MAPPER.readTree(File("../schema/fixtures/lane-subject/subject-with-lists.json").readText())
                as ObjectNode)
            .put("product", product)
    val request = body.get("requests").single()
    val requests = body.putArray("requests")
    repeat(20) { requests.add(request) }
    return LatestRecord(
        id,
        "registration/lane/$product",
        "lane",
        body,
        Instant.parse(OBSERVED),
    )
}

private fun bytesOf(
    view: LatestView,
    flags: String = CARDS_AND_SNAPSHOT,
): ByteArray =
    MockMvcBuilders.standaloneSetup(
            SnapshotController(view, FlagStates { flags }) { Instant.parse(CLOCK_NOW) }
        )
        .build()
        .perform(get(ROUTE))
        .andReturn()
        .response
        .contentAsByteArray

private fun answerOf(
    view: LatestView,
    flags: String = CARDS_AND_SNAPSHOT,
): JsonNode = MAPPER.readTree(bytesOf(view, flags))

private fun JsonNode.names(): List<String> {
    val names = mutableListOf<String>()
    get("services").forEach { names.add(it.get("name").asString()) }
    return names
}

private fun JsonNode.service(name: String): JsonNode =
    get("services").single { it.get("name").asString() == name }

private fun planned(): ObjectNode =
    MAPPER.readTree(File("../schema/fixtures/plan-undercurrent.json").readText()) as ObjectNode

private fun ObjectNode.withCard(card: String): ObjectNode = also {
    (it.get("services") as ArrayNode).add(MAPPER.readTree(card))
}

private fun ObjectNode.observedAt(at: String): ObjectNode = put("observedAt", at)

private fun label(
    pattern: String,
    number: Int,
): String = pattern.format(Locale.ROOT, number)

class PlatformCardsRouteTest :
    DescribeSpec({
        describe("GET /api/cockpit/snapshot with the platform cards") {
            it("serves a card that no plan names after the services the snapshot builds") {
                val answer =
                    answerOf(CardsView(listOf(PLAN_RECORD, cardsRecord(storedCard("Flagger")))))

                answer.names() shouldBe listOf("undercurrent", "Flagger")
            }

            it("keeps the feature with the cell off that a served card holds") {
                val card =
                    answerOf(CardsView(listOf(PLAN_RECORD, cardsRecord(storedCard("Flagger")))))
                        .service("Flagger")

                card.get("features").single().get("name").asString() shouldBe "new-search"
                card.get("features").single().get("cells").get(ENV).get("cell").asString() shouldBe
                    "off"
            }

            it(
                "serves the commit line with the time of the last post, on the line and in each asOf"
            ) {
                val card =
                    answerOf(
                            CardsView(
                                listOf(
                                    PLAN_RECORD,
                                    cardsRecord(storedCard(COMMIT_CARD, timed = true)),
                                )
                            )
                        )
                        .service(COMMIT_LINE)

                card.get("features").single().get("asOf").asString() shouldBe POSTED
                card.get("uptime").get(ENV).get("asOf").asString() shouldBe POSTED
            }

            it("keeps the time of an uptime entry that is older than its post") {
                val card =
                    answerOf(
                            CardsView(
                                listOf(
                                    PLAN_RECORD,
                                    cardsRecord(storedCardWithOldUptime("Flagger")),
                                )
                            )
                        )
                        .service("Flagger")

                card.get("uptime").get(ENV).get("asOf").asString() shouldBe THREE_HOURS_BEFORE
                card.get("features").single().get("asOf").asString() shouldBe POSTED
            }

            it("keeps the time of an uptime entry that a post stores, and serves it") {
                val database = PostgresForTests.migratedDatabase()

                val answer =
                    withPool(database) { pool ->
                        val appender =
                            SnapshotRecordAppender(pool, FlagStates { RECORDS_AND_CARDS }) {
                                Instant.parse(POSTED)
                            }
                        appender.append(
                            SnapshotPost(
                                planned()
                                    .observedAt(OBSERVED)
                                    .withCard(postedCardWithOldUptime("Flagger"))
                            )
                        )
                        answerOf(JdbcLatestView(pool))
                    }

                answer.service("Flagger").get("uptime").get(ENV).get("asOf").asString() shouldBe
                    THREE_HOURS_BEFORE
                answer.service("Flagger").get("features").single().get("asOf").asString() shouldBe
                    POSTED
            }

            it("drops a card that a later post no longer holds") {
                val database = PostgresForTests.migratedDatabase()

                val answer =
                    withPool(database) { pool ->
                        val appender =
                            SnapshotRecordAppender(pool, FlagStates { RECORDS_AND_CARDS }) {
                                Instant.parse(POSTED)
                            }
                        appender.append(SnapshotPost(planned().withCard(storedCard("Flagger"))))
                        appender.append(SnapshotPost(planned().observedAt(LATER)))
                        answerOf(JdbcLatestView(pool))
                    }

                answer.names() shouldBe listOf("undercurrent")
            }

            it(
                "answers one card when a built service has the card's name, and it is the built one"
            ) {
                val answer =
                    answerOf(
                        CardsView(listOf(PLAN_RECORD, cardsRecord(storedCard("undercurrent"))))
                    )

                answer.names() shouldBe listOf("undercurrent")
                answer.service("undercurrent").get("features").size() shouldBe 0
            }

            it("serves no card with the flag off, even when a card is stored") {
                val answer =
                    answerOf(
                        CardsView(listOf(PLAN_RECORD, cardsRecord(storedCard("Flagger")))),
                        flags = SNAPSHOT_ONLY,
                    )

                answer.names() shouldBe listOf("undercurrent")
            }

            it(
                "answers the snapshot when the store holds a row of a kind the server does not know"
            ) {
                val unknown =
                    LatestRecord(
                        9,
                        "undercurrent:future:01JZ8Q3K5M7N9P2R4T6V8W0X2Z",
                        "a-kind-from-a-later-server",
                        MAPPER.readTree("""{"anything":1}"""),
                        Instant.parse(OBSERVED),
                    )

                val answer =
                    answerOf(CardsView(listOf(PLAN_RECORD, unknown)), flags = SNAPSHOT_ONLY)

                answer.names() shouldBe listOf("undercurrent")
            }

            it(
                "leaves out the cards before any lane, and counts them in cardsLeftOut, at the cap"
            ) {
                val cards =
                    (1..40).map { storedCard(label("Card %02d ", it) + "word ".repeat(300)) }
                val lanes = (0 until 6).map { laneRecord(it + 20L, label("lane-%02d", it), 2_500) }

                val bytes =
                    bytesOf(
                        CardsView(listOf(PLAN_RECORD, cardsRecord(*cards.toTypedArray())) + lanes),
                        flags = CARDS_AND_LANES,
                    )
                val answer = MAPPER.readTree(bytes)
                val shownCards = answer.names().size - 1

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.get("lanes").toList().map { it.get("name").asString() } shouldBe
                    lanes.map { it.body.get("name").asString() }
                answer.has("lanesLeftOut") shouldBe false
                shownCards shouldBeGreaterThan 0
                answer.get("cardsLeftOut").intValue() shouldBe 40 - shownCards
            }

            it("marks each served card with platform true, and no service the snapshot builds") {
                val answer =
                    answerOf(CardsView(listOf(PLAN_RECORD, cardsRecord(storedCard("Flagger")))))

                answer.service("Flagger").get("platform").booleanValue() shouldBe true
                answer.service("undercurrent").has("platform") shouldBe false
            }

            it(
                "keeps 40 cards and six lanes of realistic size under the cap, with 8192 bytes free"
            ) {
                val cards = (1..40).map { storedCard(label("Platform service %02d", it)) }
                val lanes = (0 until 6).map { laneRecord(it + 20L, label("lane-%02d", it), 2_500) }

                val bytes =
                    bytesOf(
                        CardsView(listOf(PLAN_RECORD, cardsRecord(*cards.toTypedArray())) + lanes),
                        flags = CARDS_AND_LANES,
                    )
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP - 8_192
                answer.names().size shouldBe 41
                answer.get("lanes").size() shouldBe 6
                answer.has("cardsLeftOut") shouldBe false
                answer.has("lanesLeftOut") shouldBe false
            }

            it(
                "keeps the answer inside 65536 bytes with the cards, the hand-posted lanes and the lane subjects all on"
            ) {
                val cards = (1..40).map { storedCard(label("Platform service %02d", it)) }
                val lanes = (0 until 6).map { laneRecord(it + 20L, label("lane-%02d", it), 2_500) }
                val subjects = (1..6).map { storedLaneSubject(it + 40L, label("product-%02d", it)) }

                val bytes =
                    bytesOf(
                        CardsView(
                            listOf(PLAN_RECORD, cardsRecord(*cards.toTypedArray())) +
                                lanes +
                                subjects
                        ),
                        flags = CARDS_LANES_AND_LANE_SUBJECTS,
                    )
                val answer = MAPPER.readTree(bytes)
                val shownCards = answer.names().size - 1

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.get("lanes").size() shouldBe 6
                answer.has("lanesLeftOut") shouldBe false
                answer.get("laneSubjects").size() +
                    answer.path("laneSubjectsLeftOut").asInt() shouldBe 6
                shownCards + answer.path("cardsLeftOut").asInt() shouldBe 40
            }
        }
    })
