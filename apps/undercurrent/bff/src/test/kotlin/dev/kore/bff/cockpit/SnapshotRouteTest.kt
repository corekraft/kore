package dev.kore.bff.cockpit

import dev.kore.bff.Application
import dev.kore.bff.PostgresForTests
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.get
import dev.kore.bff.signin.FakeIssuer
import dev.kore.bff.startApp
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.ints.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import java.sql.DriverManager
import java.time.Duration
import java.time.Instant
import java.util.function.Supplier
import org.springframework.beans.factory.config.BeanDefinitionCustomizer
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ApplicationContextInitializer
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.support.GenericApplicationContext
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private const val ROUTE = "/api/cockpit/snapshot"
private const val FLAG_ON = """{"undercurrent.cockpit-snapshot":true}"""
private const val FLAGS_WITH_FEATURES =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-feature-cells":true}"""
private const val OBSERVED = "2026-12-16T10:00:00Z"
private const val LATER = "2026-12-16T12:00:00Z"
private const val POSTED = "2026-12-16T12:05:00Z"
private const val CLOCK_NOW = "2026-12-16T12:30:00Z"
private const val FLAGS_WITH_LANES =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true}"""
private const val FLAGS_WITH_FACTORY =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-factory":true}"""
private const val FLAGS_WITH_BLOCKS =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-factory":true,""" +
        """"undercurrent.cockpit-lanes":true}"""
private const val STEP_TWO = "undercurrent:planstep:01JZ8Q3K5M7N9P2R4T6V8W0X2E"
private const val STEP_GONE = "undercurrent:planstep:01JZ8Q3K5M7N9P2R4T6V8W0X2F"
private const val IDEA = "undercurrent:idea:01JZ8Q3K5M7N9P2R4T6V8W0X2A"
private const val OTHER_IDEA = "delivery-probe:idea:01JZ8Q3K5M7N9P2R4T6V8W0X2D"
private const val PLAN = "undercurrent:plan:01JZ8Q3K5M7N9P2R4T6V8W0X2B"
private const val STEP = "undercurrent:planstep:01JZ8Q3K5M7N9P2R4T6V8W0X2C"
private const val IDEA_BODY =
    """{"title":"Ship the read route","flag":null,"stage":"building","state":"building","blocked":null,"moneyAsk":false}"""
private const val FULL_IDEA =
    """{"title":"Ship the read route","flag":null,"stage":"building","state":"building","blocked":null,"moneyAsk":false,"subjectKey":"$IDEA","lastChange":null,"goal":"g","aliases":[],"fileGone":false,"replaces":null}"""
private val MAPPER = ObjectMapper()

private class FakeLatestView(
    private val records: List<LatestRecord>,
    private val lastPostAt: Instant? = Instant.parse(POSTED),
    private val blockHeartbeats: Map<String, Instant> = emptyMap(),
) : LatestView {
    var reads = 0

    override fun read(): Latest {
        reads += 1
        return Latest(records, lastPostAt, blockHeartbeats)
    }
}

private fun latest(
    id: Long,
    subjectKey: String,
    kind: String,
    body: String,
    at: String = OBSERVED,
) = LatestRecord(id, subjectKey, kind, MAPPER.readTree(body), Instant.parse(at))

private val PLAN_RECORD =
    latest(
        4,
        PLAN,
        "plan",
        """{"service":"undercurrent","purpose":"ship","source":{"file":"plan.md","version":"1"},""" +
            """"stepKeys":["$STEP"]}""",
    )

private fun stepRecord(
    id: Long,
    key: String,
    alias: String,
) =
    latest(
        id,
        key,
        "planstep",
        """{"planKey":"$PLAN","alias":"$alias","title":"t","state":"now","blockedCause":null,""" +
            """"replaces":null,"link":null,"proofLink":null}""",
    )

private const val LAST_CHECK = "2026-12-16T09:59:00Z"

private fun december(day: Int): String = "2026-12-" + day.toString().padStart(2, '0')

private fun uptimeDay(
    id: Long,
    service: String,
    env: String,
    date: String,
    downMinutes: Int,
) =
    latest(
        id,
        "$service:uptimeday:$env:$date",
        "uptimeday",
        """{"service":"$service","env":"$env","date":"$date","upMinutes":${1440 - downMinutes},""" +
            """"downMinutes":$downMinutes,"state":"up","lastRecord":"$LAST_CHECK","deploys":null}""",
    )

private fun laneBody(name: String): String =
    File("../schema/fixtures/lanes/lane-agent-runtime.json").readText().let {
        (MAPPER.readTree(it) as ObjectNode).put("name", name).toString()
    }

private fun laneRecord(
    id: Long,
    name: String,
    at: String = OBSERVED,
) = latest(id, "lane:$name", "lane", laneBody(name), at)

private fun heartbeats(vararg posts: Pair<String, String>): Map<String, Instant> =
    posts.associate { (name, at) ->
        "lane:$name" to Instant.parse(at)
    }

private fun lanesAnswer(
    view: FakeLatestView,
    now: Instant = Instant.parse(CLOCK_NOW),
): JsonNode = MAPPER.readTree(perform(view, FLAGS_WITH_LANES, now).response.contentAsString)

private const val BYTE_CAP = 65_536
private val LONGEST_OWNER_URL = "https://github.com/corekraft/kore/issues/" + "9".repeat(39)

private fun factoryBody(): String =
    File("../schema/fixtures/factory/factory-all-well.json").readText()

private fun factoryRecord(at: String = OBSERVED) =
    latest(20, "factory:main", "factory", factoryBody(), at)

private val LONGEST_TEXT = "é".repeat(80)

private fun fullFactoryRecord(): LatestRecord {
    val body = MAPPER.readTree(factoryBody()) as ObjectNode
    body.put("release", LONGEST_TEXT)
    val owner = body.putArray("owner")
    repeat(10) { owner.addObject().put("text", LONGEST_TEXT).put("url", LONGEST_OWNER_URL) }
    val totals = body.get("totals") as ObjectNode
    val tiers = totals.putArray("ticketsByTier")
    repeat(20) { tiers.addObject().put("tier", "t".repeat(40)).put("open", Long.MAX_VALUE) }
    val terminals = totals.putArray("terminals")
    repeat(4) {
        terminals
            .addObject()
            .put("host", "h".repeat(40))
            .put("live", Long.MAX_VALUE)
            .put("working", Long.MAX_VALUE)
    }
    return latest(20, "factory:main", "factory", body.toString())
}

private fun largeLanes(count: Int): List<LatestRecord> =
    laneNames(count).mapIndexed { index, name ->
        val body = MAPPER.readTree(laneBody(name)) as ObjectNode
        val row = body.get("bench")[0] as ObjectNode
        val bench = body.putArray("bench")
        repeat(20) { bench.add(row.deepCopy().put("row", LONGEST_TEXT)) }
        latest(index + 30L, "lane:$name", "lane", body.toString())
    }

private fun factoryHeartbeat(at: String): Map<String, Instant> =
    mapOf("factory:main" to Instant.parse(at))

private fun factoryView(
    postedAt: String,
    records: List<LatestRecord> = listOf(PLAN_RECORD),
) =
    FakeLatestView(
        records + factoryRecord(),
        blockHeartbeats = factoryHeartbeat(postedAt),
    )

private fun factoryAnswer(
    view: FakeLatestView,
    flags: String = FLAGS_WITH_FACTORY,
    now: Instant = Instant.parse(CLOCK_NOW),
): JsonNode = MAPPER.readTree(perform(view, flags, now).response.contentAsString)

private fun crowd(
    ages: Map<String, Duration>,
    plan: List<LatestRecord> = listOf(PLAN_RECORD),
): FakeLatestView =
    FakeLatestView(
        plan + ages.keys.mapIndexed { index, name -> laneRecord(index + 10L, name) },
        blockHeartbeats =
            ages.entries.associate { (name, age) ->
                "lane:$name" to Instant.parse(CLOCK_NOW).minus(age)
            },
    )

private fun laneNames(count: Int): List<String> = List(count) { "lane-" + "$it".padStart(3, '0') }

private fun mixedAges(age: (Long) -> Duration): Map<String, Duration> =
    laneNames(100).withIndex().associate { (index, name) -> name to age(index * 7L % 100) }

private fun youngest(
    ages: Map<String, Duration>,
    count: Int,
): List<String> = ages.entries.sortedBy { it.value }.take(count).map { it.key }.sorted()

private fun answerBytes(view: FakeLatestView): ByteArray =
    perform(view, FLAGS_WITH_LANES).response.contentAsByteArray

private fun JsonNode.shownLanes(): List<String> =
    get("lanes").toList().map { it.get("name").asString() }

private fun twoLanes(goalOfNewest: String): FakeLatestView =
    FakeLatestView(
        listOf(
            PLAN_RECORD,
            laneRecord(1, "older"),
            latest(
                2,
                "lane:newer",
                "lane",
                (MAPPER.readTree(laneBody("newer")) as ObjectNode)
                    .put("goal", goalOfNewest)
                    .toString(),
            ),
        ),
        blockHeartbeats =
            heartbeats("older" to "2026-12-16T12:10:00Z", "newer" to "2026-12-16T12:20:00Z"),
    )

private fun goalThatFillsTheCap(): String =
    "x".repeat(BYTE_CAP - answerBytes(twoLanes("x")).size + 1)

private fun snapshotOf(records: List<LatestRecord>): JsonNode =
    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

private fun featuresOf(records: List<LatestRecord>): JsonNode {
    val body = perform(FakeLatestView(records), FLAGS_WITH_FEATURES).response.contentAsString
    return MAPPER.readTree(body)
}

private fun perform(
    view: LatestView?,
    flagState: String? = FLAG_ON,
    now: Instant = Instant.parse(CLOCK_NOW),
): MvcResult =
    MockMvcBuilders.standaloneSetup(SnapshotController(view, FlagStates { flagState }) { now })
        .build()
        .perform(get(ROUTE))
        .andReturn()

private fun JsonNode.service(name: String): JsonNode =
    get("services").single { it.get("name").asString() == name }

class SnapshotRouteTest :
    DescribeSpec({
        describe("GET /api/cockpit/snapshot with the lanes flag") {
            it("answers the newest record of each lane, ordered by name, with asOf and silent") {
                val view =
                    FakeLatestView(
                        listOf(
                            PLAN_RECORD,
                            laneRecord(7, "undercurrent-lead"),
                            laneRecord(9, "agent-runtime"),
                        ),
                        blockHeartbeats =
                            heartbeats(
                                "agent-runtime" to "2026-12-16T12:20:00Z",
                                "undercurrent-lead" to "2026-12-16T11:45:00Z",
                            ),
                    )

                val lanes = lanesAnswer(view).get("lanes")

                lanes.toList().map { it.get("name").asString() } shouldBe
                    listOf("agent-runtime", "undercurrent-lead")
                lanes.toList().map { it.get("asOf").asString() } shouldBe
                    listOf("2026-12-16T12:20:00Z", "2026-12-16T11:45:00Z")
                lanes.toList().map { it.get("silent").asBoolean() } shouldBe listOf(false, true)
                (lanes[0] as ObjectNode).deepCopy().apply {
                    remove("asOf")
                    remove("silent")
                } shouldBe MAPPER.readTree(laneBody("agent-runtime"))
            }

            it("leaves a stored registration report out of lanes and keeps a hand-posted lane") {
                val registration =
                    latest(
                        11,
                        "registration/lane/undercurrent",
                        "lane",
                        """{"schemaVersion":1,"kind":"lane","product":"undercurrent",""" +
                            """"observedAt":"2026-12-23T06:00:00Z"}""",
                        LATER,
                    )
                val view =
                    FakeLatestView(
                        listOf(PLAN_RECORD, registration, laneRecord(7, "undercurrent-lead")),
                        blockHeartbeats = heartbeats("undercurrent-lead" to "2026-12-16T11:45:00Z"),
                    )

                val lanes = lanesAnswer(view).get("lanes")

                lanes.toList().map { it.get("name").asString() } shouldBe
                    listOf("undercurrent-lead")
            }

            it("calls a lane silent from 30 minutes after its last post, and not before") {
                val view =
                    FakeLatestView(
                        listOf(laneRecord(1, "just-in-time"), laneRecord(2, "just-late")),
                        lastPostAt = null,
                        blockHeartbeats =
                            heartbeats(
                                "just-in-time" to "2026-12-16T12:00:01Z",
                                "just-late" to "2026-12-16T12:00:00Z",
                            ),
                    )

                lanesAnswer(view).get("lanes").toList().map {
                    it.get("silent").asBoolean()
                } shouldBe listOf(false, true)
            }

            it("reads the silence of a lane at the injected time") {
                val view =
                    FakeLatestView(
                        listOf(laneRecord(1, "agent-runtime")),
                        lastPostAt = null,
                        blockHeartbeats = heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                lanesAnswer(view, Instant.parse("2026-12-16T12:49:59Z"))
                    .get("lanes")
                    .single()
                    .get("silent")
                    .asBoolean() shouldBe false
                lanesAnswer(view, Instant.parse("2026-12-16T12:50:00Z"))
                    .get("lanes")
                    .single()
                    .get("silent")
                    .asBoolean() shouldBe true
            }

            it("answers 200 with lanes and no plan and no snapshot post, with empty plans") {
                val view =
                    FakeLatestView(
                        listOf(laneRecord(1, "agent-runtime", LATER)),
                        lastPostAt = null,
                        blockHeartbeats = heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                val result = perform(view, FLAGS_WITH_LANES)

                result.response.status shouldBe 200
                val answer = MAPPER.readTree(result.response.contentAsString)
                answer.get("observedAt").asString() shouldBe "2026-12-16T12:20:00Z"
                answer.get("generatedAt").asString() shouldBe LATER
                answer.get("services").size() shouldBe 0
                answer.get("plans").size() shouldBe 0
                answer.get("changes").size() shouldBe 0
                answer.get("lanes").size() shouldBe 1
                SchemaCheck.check(answer).shouldBeEmpty()
            }

            it("answers a lane that has no heartbeat row with the time of its record") {
                val view =
                    FakeLatestView(
                        listOf(laneRecord(1, "agent-runtime", "2026-12-16T12:10:00Z")),
                        null,
                    )

                val lane = lanesAnswer(view).get("lanes").single()

                lane.get("asOf").asString() shouldBe "2026-12-16T12:10:00Z"
                lane.get("silent").asBoolean() shouldBe false
            }

            it("answers 404 with lanes flag on and neither a plan nor a lane") {
                perform(FakeLatestView(emptyList(), lastPostAt = null), FLAGS_WITH_LANES)
                    .response
                    .status shouldBe 404
            }

            it("answers the plan answer with an empty lanes list while no lane has posted") {
                val answer = lanesAnswer(FakeLatestView(listOf(PLAN_RECORD)))

                answer.get("lanes").size() shouldBe 0
                answer.get("plans").size() shouldBe 1
            }

            it(
                "keeps the answer of the plan and the ideas the same, and adds the lanes after them"
            ) {
                val records = listOf(PLAN_RECORD, latest(2, IDEA, "idea", FULL_IDEA, LATER))
                val without =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)
                val view =
                    FakeLatestView(
                        records + laneRecord(3, "agent-runtime", "2026-12-16T13:00:00Z"),
                        blockHeartbeats = heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                val with = lanesAnswer(view) as ObjectNode

                with.get("lanes").size() shouldBe 1
                with.deepCopy().apply { remove("lanes") } shouldBe
                    (without as ObjectNode).deepCopy().apply {
                        put("generatedAt", "2026-12-16T13:00:00Z")
                    }
                SchemaCheck.check(with).shouldBeEmpty()
            }

            it("answers no lanes key, and the old answer, while the lanes flag is off") {
                val base = listOf(PLAN_RECORD, latest(2, IDEA, "idea", IDEA_BODY, LATER))
                val old = MAPPER.readTree(perform(FakeLatestView(base)).response.contentAsString)
                val view =
                    FakeLatestView(
                        base + laneRecord(3, "agent-runtime", "2026-12-16T13:00:00Z"),
                        blockHeartbeats = heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                val answer = MAPPER.readTree(perform(view).response.contentAsString)

                answer.has("lanes") shouldBe false
                answer shouldBe old
            }

            it("answers 404 with lane records only, while the lanes flag is off") {
                val view =
                    FakeLatestView(
                        listOf(laneRecord(1, "agent-runtime")),
                        lastPostAt = null,
                        blockHeartbeats = heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                perform(view).response.status shouldBe 404
            }

            it("answers 404 while the snapshot flag is off, even with the lanes flag on") {
                val view = FakeLatestView(listOf(laneRecord(1, "agent-runtime")), null)

                perform(view, """{"undercurrent.cockpit-lanes":true}""").response.status shouldBe
                    404
                view.reads shouldBe 0
            }
        }

        describe("GET /api/cockpit/snapshot with the factory flag") {
            it("answers the newest factory record as factory, with asOf and stale") {
                val answer = factoryAnswer(factoryView("2026-12-16T12:20:00Z"))

                val factory = answer.get("factory") as ObjectNode
                factory.get("asOf").asString() shouldBe "2026-12-16T12:20:00Z"
                factory.get("stale").asBoolean() shouldBe false
                factory.deepCopy().apply {
                    remove("asOf")
                    remove("stale")
                } shouldBe MAPPER.readTree(factoryBody())
                answer.has("lanes") shouldBe false
                SchemaCheck.check(answer).shouldBeEmpty()
            }

            it("calls the factory stale when its last post is older than 30 minutes") {
                val view = factoryView("2026-12-16T12:20:00Z")
                val staleAt = { now: String ->
                    factoryAnswer(view, now = Instant.parse(now))
                        .get("factory")
                        .get("stale")
                        .asBoolean()
                }

                staleAt("2026-12-16T12:50:00Z") shouldBe false
                staleAt("2026-12-16T12:50:01Z") shouldBe true
            }

            it("answers a factory record that has no heartbeat row with the time of its record") {
                val view = FakeLatestView(listOf(PLAN_RECORD, factoryRecord()))

                val factory = factoryAnswer(view).get("factory")

                factory.get("asOf").asString() shouldBe OBSERVED
                factory.get("stale").asBoolean() shouldBe true
            }

            it("answers 200 with a factory record and no plan and no snapshot post") {
                val view =
                    FakeLatestView(
                        listOf(factoryRecord(LATER)),
                        lastPostAt = null,
                        blockHeartbeats = factoryHeartbeat("2026-12-16T12:20:00Z"),
                    )

                val result = perform(view, FLAGS_WITH_FACTORY)

                result.response.status shouldBe 200
                val answer = MAPPER.readTree(result.response.contentAsString)
                answer.get("observedAt").asString() shouldBe "2026-12-16T12:20:00Z"
                answer.get("generatedAt").asString() shouldBe LATER
                answer.get("services").size() shouldBe 0
                answer.get("plans").size() shouldBe 0
                answer.get("changes").size() shouldBe 0
                answer.has("lanes") shouldBe false
                answer.has("factory") shouldBe true
                SchemaCheck.check(answer).shouldBeEmpty()
            }

            it("answers the factory and the lanes together, with the newest post as observedAt") {
                val view =
                    FakeLatestView(
                        listOf(factoryRecord(), laneRecord(1, "agent-runtime", LATER)),
                        lastPostAt = null,
                        blockHeartbeats =
                            factoryHeartbeat("2026-12-16T12:25:00Z") +
                                heartbeats("agent-runtime" to "2026-12-16T12:20:00Z"),
                    )

                val answer = factoryAnswer(view, FLAGS_WITH_BLOCKS)

                answer.get("observedAt").asString() shouldBe "2026-12-16T12:25:00Z"
                answer.get("generatedAt").asString() shouldBe LATER
                answer.get("lanes").size() shouldBe 1
                answer.has("factory") shouldBe true
                SchemaCheck.check(answer).shouldBeEmpty()
            }

            it("answers an empty lanes list beside the factory while no lane has posted") {
                val view = FakeLatestView(listOf(factoryRecord()), lastPostAt = null)

                val answer = factoryAnswer(view, FLAGS_WITH_BLOCKS)

                answer.get("lanes").size() shouldBe 0
                answer.has("factory") shouldBe true
            }

            it("moves generatedAt to the time of a newer factory record") {
                val view =
                    FakeLatestView(listOf(PLAN_RECORD, factoryRecord("2026-12-16T13:00:00Z")))

                factoryAnswer(view).get("generatedAt").asString() shouldBe "2026-12-16T13:00:00Z"
            }

            it("answers no factory key, and the old answer, while the factory flag is off") {
                val base = listOf(PLAN_RECORD, latest(2, IDEA, "idea", IDEA_BODY, LATER))
                val old = MAPPER.readTree(perform(FakeLatestView(base)).response.contentAsString)
                val view =
                    FakeLatestView(
                        base + factoryRecord("2026-12-16T13:00:00Z"),
                        blockHeartbeats = factoryHeartbeat("2026-12-16T12:20:00Z"),
                    )

                val answer = MAPPER.readTree(perform(view).response.contentAsString)

                answer.has("factory") shouldBe false
                answer shouldBe old
                factoryAnswer(view, FLAGS_WITH_LANES).has("factory") shouldBe false
            }

            it("answers 404 with a factory record only, while the factory flag is off") {
                val view = FakeLatestView(listOf(factoryRecord()), lastPostAt = null)

                perform(view).response.status shouldBe 404
                perform(view, FLAGS_WITH_LANES).response.status shouldBe 404
            }

            it("answers no factory key while no factory record is stored") {
                factoryAnswer(FakeLatestView(listOf(PLAN_RECORD))).has("factory") shouldBe false
                perform(FakeLatestView(emptyList(), lastPostAt = null), FLAGS_WITH_FACTORY)
                    .response
                    .status shouldBe 404
            }

            it("keeps large lanes and a full factory record within 65536 bytes") {
                for (plan in listOf(listOf(PLAN_RECORD), emptyList())) {
                    val view = FakeLatestView(plan + fullFactoryRecord() + largeLanes(20))

                    val bytes = perform(view, FLAGS_WITH_BLOCKS).response.contentAsByteArray

                    bytes.size shouldBeLessThanOrEqual BYTE_CAP
                    val answer = MAPPER.readTree(bytes)
                    answer.get("factory").get("owner").size() shouldBe 10
                    val shown = answer.get("lanes").size()
                    shown shouldBeGreaterThan 0
                    answer.get("lanesLeftOut").intValue() shouldBe 20 - shown
                    bytes.size +
                        MAPPER.writeValueAsBytes(answer.get("lanes")[0]).size shouldBeGreaterThan
                        BYTE_CAP
                    SchemaCheck.check(answer).shouldBeEmpty()
                }
            }

            it("keeps the answer of a full factory record alone within 65536 bytes") {
                val view = FakeLatestView(listOf(fullFactoryRecord()), lastPostAt = null)

                for (flags in listOf(FLAGS_WITH_FACTORY, FLAGS_WITH_BLOCKS)) {
                    perform(view, flags).response.contentAsByteArray.size shouldBeLessThanOrEqual
                        BYTE_CAP
                }
            }
        }

        describe("GET /api/cockpit/snapshot with more lanes than 65536 bytes hold") {
            it("leaves out silent lanes first, oldest first, and states how many") {
                val ages = mixedAges(Duration::ofMinutes)

                val bytes = answerBytes(crowd(ages))
                val answer = MAPPER.readTree(bytes)
                val shown = answer.shownLanes()

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                shown shouldBe youngest(ages, shown.size)
                answer.get("lanes").count { !it.get("silent").asBoolean() } shouldBe 30
                answer.get("lanesLeftOut").intValue() shouldBe 100 - shown.size
                val silentLane = answer.get("lanes").first { it.get("silent").asBoolean() }
                bytes.size + MAPPER.writeValueAsBytes(silentLane).size shouldBeGreaterThan BYTE_CAP
                SchemaCheck.check(answer).shouldBeEmpty()
            }

            it("leaves out the oldest of the lanes that are not silent when no lane is silent") {
                val ages = mixedAges(Duration::ofSeconds)

                val bytes = answerBytes(crowd(ages))
                val answer = MAPPER.readTree(bytes)
                val shown = answer.shownLanes()

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                shown shouldBe youngest(ages, shown.size)
                answer.get("lanesLeftOut").intValue() shouldBe 100 - shown.size
            }

            it("answers every lane, and no lanesLeftOut, at exactly 65536 bytes") {
                val bytes = answerBytes(twoLanes(goalThatFillsTheCap()))
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBe BYTE_CAP
                answer.shownLanes() shouldBe listOf("newer", "older")
                answer.has("lanesLeftOut") shouldBe false
            }

            it("counts bytes, not characters, and leaves out one lane at 65537 bytes") {
                val goal = goalThatFillsTheCap().dropLast(1) + "é"

                val bytes = answerBytes(twoLanes(goal))
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.shownLanes() shouldBe listOf("newer")
                answer.get("lanesLeftOut").intValue() shouldBe 1
            }

            it("keeps the answer under the cap with lanes and no plan") {
                val ages = mixedAges(Duration::ofMinutes)

                val bytes = answerBytes(crowd(ages, plan = emptyList()))
                val answer = MAPPER.readTree(bytes)
                val shown = answer.shownLanes()

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                shown shouldBe youngest(ages, shown.size)
                answer.get("lanesLeftOut").intValue() shouldBe 100 - shown.size
            }

            it("leaves out every lane when the rest of the answer leaves no room for one") {
                val wide =
                    latest(
                        4,
                        PLAN,
                        "plan",
                        """{"service":"undercurrent","purpose":"${"x".repeat(65_000)}",""" +
                            """"source":{"file":"plan.md","version":"1"},"stepKeys":[]}""",
                    )
                val ages = laneNames(2).associateWith { Duration.ofMinutes(1) }

                val bytes = answerBytes(crowd(ages, plan = listOf(wide)))
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.get("lanes").size() shouldBe 0
                answer.get("lanesLeftOut").intValue() shouldBe 2
            }
        }

        describe("GET /api/cockpit/snapshot") {
            it("answers each idea under the service its subject key names, with no features") {
                val view =
                    FakeLatestView(
                        listOf(
                            PLAN_RECORD,
                            latest(2, IDEA, "idea", IDEA_BODY, LATER),
                            latest(3, OTHER_IDEA, "idea", IDEA_BODY),
                        )
                    )

                val answer = MAPPER.readTree(perform(view).response.contentAsString)

                answer.get("generatedAt").asString() shouldBe LATER
                val idea = answer.service("undercurrent").get("ideas").single() as ObjectNode
                idea.get("asOf").asString() shouldBe POSTED
                idea.deepCopy().apply { remove("asOf") } shouldBe MAPPER.readTree(IDEA_BODY)
                answer.service("undercurrent").get("features").size() shouldBe 0
                answer.service("undercurrent").get("uptime").size() shouldBe 0
                answer.service("delivery-probe").get("ideas").size() shouldBe 1
            }

            it("answers each plan with its steps, and a step's lastChange as null") {
                val step = stepRecord(5, STEP, "read-route")

                val answer =
                    MAPPER.readTree(
                        perform(FakeLatestView(listOf(PLAN_RECORD, step))).response.contentAsString
                    )

                val plan = answer.get("plans").single()
                plan.get("service").asString() shouldBe "undercurrent"
                plan.get("purpose").asString() shouldBe "ship"
                val answered = plan.get("steps").single()
                answered.get("alias").asString() shouldBe "read-route"
                answered.get("subjectKey").asString() shouldBe STEP
                answered.get("lastChange").isNull shouldBe true
                answered.get("link").isNull shouldBe true
                answered.get("proofLink").isNull shouldBe true
                answered.has("planKey") shouldBe false
            }

            it("answers a service that has only a plan, with no ideas, no features and no uptime") {
                val records = listOf(PLAN_RECORD, stepRecord(5, STEP, "read-route"))

                val answer =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

                answer.get("services") shouldBe
                    MAPPER.readTree(
                        """[{"name":"undercurrent","ideas":[],"features":[],"uptime":{}}]"""
                    )
            }

            it("answers a service once, with its idea, when it has both an idea and a plan") {
                val records =
                    listOf(
                        PLAN_RECORD,
                        stepRecord(5, STEP, "read-route"),
                        latest(2, IDEA, "idea", IDEA_BODY),
                    )

                val answer =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

                answer.get("services").toList().map { it.get("name").asString() } shouldBe
                    listOf("undercurrent")
                answer.service("undercurrent").get("ideas").size() shouldBe 1
            }

            it(
                "answers the services of the ideas and of the plans by name, whatever the record order"
            ) {
                val otherPlan =
                    latest(
                        8,
                        "billing:plan:b.md",
                        "plan",
                        """{"service":"billing","purpose":"p","source":{"file":"b.md","version":"1"},"stepKeys":[]}""",
                    )
                val records =
                    listOf(PLAN_RECORD, otherPlan, latest(3, OTHER_IDEA, "idea", IDEA_BODY))

                val answer =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

                answer.get("services").toList().map { it.get("name").asString() } shouldBe
                    listOf("billing", "delivery-probe", "undercurrent")
            }

            it("answers the steps in the order the plan names them, and not a step it dropped") {
                val plan =
                    latest(
                        4,
                        PLAN,
                        "plan",
                        """{"service":"undercurrent","purpose":"ship","source":{"file":"p.md","version":"1"},""" +
                            """"stepKeys":["$STEP_TWO","$STEP"]}""",
                    )
                val records =
                    listOf(
                        plan,
                        stepRecord(5, STEP, "one"),
                        stepRecord(6, STEP_TWO, "two"),
                        stepRecord(7, STEP_GONE, "gone"),
                    )

                val answer =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

                answer.get("plans").single().get("steps").toList().map {
                    it.get("alias").asString()
                } shouldBe listOf("two", "one")
            }

            it(
                "answers observedAt as the time of the last post, and every field the schema requires"
            ) {
                val records =
                    listOf(
                        PLAN_RECORD,
                        stepRecord(5, STEP, "read-route"),
                        latest(2, IDEA, "idea", FULL_IDEA, LATER),
                    )

                val answer =
                    MAPPER.readTree(perform(FakeLatestView(records)).response.contentAsString)

                answer.get("observedAt").asString() shouldBe POSTED
                SchemaCheck.check(answer) shouldBe emptyList()
            }

            it(
                "answers 404 when the latest view holds no plan record, so the page keeps the file"
            ) {
                perform(FakeLatestView(listOf(latest(2, IDEA, "idea", IDEA_BODY))))
                    .response
                    .status shouldBe 404
                perform(FakeLatestView(emptyList())).response.status shouldBe 404
            }

            it("answers 404 when a plan is stored and no post time is known") {
                perform(FakeLatestView(listOf(PLAN_RECORD), lastPostAt = null))
                    .response
                    .status shouldBe 404
            }

            it("copies no token and no private path from a plan step into the answer") {
                val step =
                    latest(
                        6,
                        STEP,
                        "planstep",
                        """
                        {"planKey":"$PLAN","alias":"a","title":"t","state":"now",
                         "blockedCause":null,"replaces":null,
                         "token":"${"ghp_" + "example"}","path":"/home/agent/secret"}
                        """
                            .trimIndent(),
                    )

                val text =
                    perform(FakeLatestView(listOf(PLAN_RECORD, step))).response.contentAsString

                MAPPER.readTree(text)
                    .get("plans")
                    .single()
                    .get("steps")
                    .single()
                    .get("alias")
                    .asString() shouldBe "a"
                text shouldNotContain ("ghp_" + "example")
                text shouldNotContain "/home/agent"
            }

            it(
                "answers each environment's state, last record, deploys and as-of from its newest record"
            ) {
                val records =
                    listOf(
                        PLAN_RECORD,
                        uptimeDay(10, "undercurrent", "prod", "2026-12-15", 0),
                        latest(
                            11,
                            "undercurrent:uptimeday:prod:2026-12-16",
                            "uptimeday",
                            """{"service":"undercurrent","env":"prod","date":"2026-12-16",""" +
                                """"upMinutes":1410,"downMinutes":30,"state":"down",""" +
                                """"lastRecord":"$LAST_CHECK","deploys":{"count":2,"downNear":1}}""",
                            LATER,
                        ),
                        uptimeDay(12, "undercurrent", "nonprod", "2026-12-16", 0),
                    )

                val answer = snapshotOf(records)

                val uptime = answer.service("undercurrent").get("uptime")
                val prod = uptime.get("prod")
                prod.get("state").asString() shouldBe "down"
                prod.get("lastRecord").asString() shouldBe LAST_CHECK
                prod.get("deploys") shouldBe MAPPER.readTree("""{"count":2,"downNear":1}""")
                prod.get("asOf").asString() shouldBe LATER
                uptime.get("nonprod").get("state").asString() shouldBe "up"
                SchemaCheck.check(answer) shouldBe emptyList()
            }

            it("answers the strip with the newest 14 days of an environment, sorted by date") {
                val days =
                    (1..16).map { day ->
                        uptimeDay(20L + day, "undercurrent", "prod", december(day), 0)
                    }

                val strip =
                    snapshotOf(listOf(PLAN_RECORD) + days.reversed())
                        .service("undercurrent")
                        .get("uptime")
                        .get("prod")
                        .get("strip")

                strip.toList().map { it.get("date").asString() } shouldBe (3..16).map(::december)
                strip.first() shouldBe
                    MAPPER.readTree("""{"date":"2026-12-03","upMinutes":1440,"downMinutes":0}""")
            }

            it("answers worstDay as the day of the strip with the most down minutes") {
                val records =
                    listOf(
                        PLAN_RECORD,
                        uptimeDay(10, "undercurrent", "prod", "2026-12-14", 5),
                        uptimeDay(11, "undercurrent", "prod", "2026-12-15", 90),
                        uptimeDay(12, "undercurrent", "prod", "2026-12-16", 10),
                    )

                val worst =
                    snapshotOf(records)
                        .service("undercurrent")
                        .get("uptime")
                        .get("prod")
                        .get("worstDay")

                worst shouldBe MAPPER.readTree("""{"date":"2026-12-15","downMinutes":90}""")
            }

            it("answers worstDay as null when every day of the strip has zero down minutes") {
                val records =
                    listOf(
                        PLAN_RECORD,
                        uptimeDay(10, "undercurrent", "prod", "2026-12-15", 0),
                        uptimeDay(11, "undercurrent", "prod", "2026-12-16", 0),
                    )

                val worst =
                    snapshotOf(records)
                        .service("undercurrent")
                        .get("uptime")
                        .get("prod")
                        .get("worstDay")

                worst.isNull shouldBe true
            }

            it("answers a service's uptime only from the records whose body names that service") {
                val records =
                    listOf(
                        PLAN_RECORD,
                        uptimeDay(10, "billing", "prod", "2026-12-16", 60),
                    )

                snapshotOf(records).service("undercurrent").get("uptime") shouldBe
                    MAPPER.readTree("{}")
            }

            it("answers 404 and reads no record while the flag is off") {
                val view = FakeLatestView(listOf(latest(2, IDEA, "idea", IDEA_BODY)))

                perform(view, flagState = null).response.status shouldBe 404
                view.reads shouldBe 0
            }

            it("answers 503 while no database is configured for the records") {
                perform(view = null).response.status shouldBe 503
            }
        }
    })

private val SIGNED_OUT_VIEW = FakeLatestView(listOf(PLAN_RECORD, stepRecord(5, STEP, "read-route")))

private val FLAG_ON_AND_COUNTING_VIEW =
    ApplicationContextInitializer<GenericApplicationContext> { context ->
        context.registerBean(
            "snapshotFlagOn",
            FlagStates::class.java,
            Supplier { FlagStates { FLAG_ON } },
            BeanDefinitionCustomizer {
                it.isPrimary = true
            },
        )
        context.registerBean("countingView", LatestView::class.java, Supplier { SIGNED_OUT_VIEW })
    }

class SnapshotRouteSignedOutTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext

        beforeSpec {
            context =
                SpringApplicationBuilder(Application::class.java)
                    .initializers(FLAG_ON_AND_COUNTING_VIEW)
                    .properties(
                        "spring.jmx.enabled=false",
                        "GOLDEN_PATH_SIGNIN=true",
                        "OIDC_ISSUER_URI=${FakeIssuer.uri}",
                        "OIDC_CLIENT_ID=golden-path",
                        "OIDC_CLIENT_SECRET=test-only-secret-value",
                    )
                    .run("--server.port=0")
        }
        afterSpec { context.close() }

        describe("GET /api/cockpit/snapshot with the snapshot flag on and sign-in on") {
            it("sends a signed-out request to sign-in and reads and answers no record") {
                val response = context.get(ROUTE)

                response.statusCode() shouldBe 302
                response.headers().firstValue("Location").orElse("") shouldNotContain ROUTE
                response.body() shouldNotContain "read-route"
                SIGNED_OUT_VIEW.reads shouldBe 0
            }
        }
    })

class SnapshotRouteSignInTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext

        beforeSpec {
            context =
                startApp(
                    "GOLDEN_PATH_SIGNIN=true",
                    "OIDC_ISSUER_URI=${FakeIssuer.uri}",
                    "OIDC_CLIENT_ID=golden-path",
                    "OIDC_CLIENT_SECRET=test-only-secret-value",
                )
        }
        afterSpec { context.close() }

        describe("GET /api/cockpit/snapshot with sign-in on") {
            it("refuses a request without sign-in") {
                context.get(ROUTE).statusCode() shouldBe 302
            }
        }
    })

class JdbcLatestViewTest :
    DescribeSpec({
        describe("JdbcLatestView") {
            it("returns only the newest record of each subject") {
                val database = PostgresForTests.migratedDatabase()
                DriverManager.getConnection(database.url, database.username, database.password)
                    .use { connection ->
                        connection.createStatement().use { statement ->
                            statement.execute("INSERT INTO subject (subjectKey) VALUES ('$IDEA')")
                            statement.execute(
                                """
                                INSERT INTO record (subjectKey, kind, body, schemaVersion,
                                    observedAt, source, sourceVersion)
                                VALUES ('$IDEA', 'idea', '{"title":"old"}', 1, '$OBSERVED', 'cockpit', '1'),
                                       ('$IDEA', 'idea', '{"title":"new"}', 1, '$LATER', 'cockpit', '1')
                                """
                                    .trimIndent()
                            )
                        }
                    }

                withPool(database) { pool ->
                    val records = JdbcLatestView(pool).read().records

                    records.size shouldBe 1
                    records.single().body.get("title").asString() shouldBe "new"
                    records.single().observedAt shouldBe Instant.parse(LATER)
                }
            }

            it("returns the time of the last post from the heartbeat, and null before any post") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool -> JdbcLatestView(pool).read().lastPostAt shouldBe null }
                DriverManager.getConnection(database.url, database.username, database.password)
                    .use { connection ->
                        connection.createStatement().use {
                            it.execute("INSERT INTO heartbeat VALUES ('cockpit', '$POSTED')")
                        }
                    }

                withPool(database) { pool ->
                    JdbcLatestView(pool).read().lastPostAt shouldBe Instant.parse(POSTED)
                }
            }

            it("returns the heartbeat of each lane and of the factory, and no other heartbeat") {
                val database = PostgresForTests.migratedDatabase()
                DriverManager.getConnection(database.url, database.username, database.password)
                    .use { connection ->
                        connection.createStatement().use {
                            it.execute(
                                "INSERT INTO heartbeat VALUES ('cockpit', '$POSTED'), " +
                                    "('lane:agent-runtime', '2026-12-16T12:20:00Z'), " +
                                    "('lane:delivery-probe', '2026-12-16T11:00:00Z'), " +
                                    "('factory:main', '2026-12-16T11:30:00Z'), " +
                                    "('cockpit-factory', '2026-12-16T11:40:00Z')"
                            )
                        }
                    }

                withPool(database) { pool ->
                    JdbcLatestView(pool).read().blockHeartbeats shouldBe
                        heartbeats(
                            "agent-runtime" to "2026-12-16T12:20:00Z",
                            "delivery-probe" to "2026-12-16T11:00:00Z",
                        ) + factoryHeartbeat("2026-12-16T11:30:00Z")
                }
            }

            it("gives the snapshot route the factory record that the factory post stored") {
                val database = PostgresForTests.migratedDatabase()
                val body = MAPPER.readTree(factoryBody())

                withPool(database) { pool ->
                    FactoryRecordAppender(
                            pool,
                            FlagStates { """{"$RECORDS_FLAG":true}""" },
                        ) {
                            Instant.parse(POSTED)
                        }
                        .append(FactoryPost(body)) shouldBe AppendResult.Appended

                    val controller =
                        SnapshotController(
                            JdbcLatestView(pool),
                            FlagStates { FLAGS_WITH_FACTORY },
                        ) {
                            Instant.parse("2026-12-16T13:00:00Z")
                        }
                    val factory = controller.read().body!!.get("factory")

                    factory.get("asOf").asString() shouldBe POSTED
                    factory.get("stale").asBoolean() shouldBe true
                    factory.get("main") shouldBe body.get("main")
                }
            }

            describe("GET /api/cockpit/snapshot with the product and service records") {
                val undercurrentProduct =
                    """{"slug":"undercurrent","name":"Undercurrent: the factory view",""" +
                        """"domains":["undercurrent","kore-api","factory"],"lane":null}"""
                val flaggerProduct =
                    """{"slug":"flagger","name":"Flagger","domains":["app-flags"],""" +
                        """"lane":{"working":4,"blocked":1,"spendTodayUsd":12.4,"asOf":"2026-12-16T08:55:00Z"}}"""

                it("answers the products sorted by slug") {
                    val answer =
                        snapshotOf(
                            listOf(
                                PLAN_RECORD,
                                latest(
                                    11,
                                    "undercurrent:product:undercurrent",
                                    "product",
                                    undercurrentProduct,
                                ),
                                latest(12, "flagger:product:flagger", "product", flaggerProduct),
                            )
                        )

                    answer.get("products") shouldBe
                        MAPPER.readTree("[$flaggerProduct,$undercurrentProduct]")
                }

                it("gives a service the domain of its service record, and keeps a null domain") {
                    val answer =
                        snapshotOf(
                            listOf(
                                PLAN_RECORD,
                                latest(2, IDEA, "idea", IDEA_BODY),
                                latest(3, OTHER_IDEA, "idea", IDEA_BODY),
                                latest(
                                    13,
                                    "undercurrent:service:undercurrent",
                                    "service",
                                    """{"name":"undercurrent","domain":"undercurrent"}""",
                                ),
                                latest(
                                    14,
                                    "delivery-probe:service:delivery-probe",
                                    "service",
                                    """{"name":"delivery-probe","domain":null}""",
                                ),
                            )
                        )

                    answer.service("undercurrent").get("domain").asString() shouldBe "undercurrent"
                    answer.service("delivery-probe").get("domain").isNull shouldBe true
                }

                it("answers no products key when no product record exists") {
                    snapshotOf(listOf(PLAN_RECORD)).has("products") shouldBe false
                }

                it("answers no domain key for a service with no service record") {
                    snapshotOf(listOf(PLAN_RECORD, latest(2, IDEA, "idea", IDEA_BODY)))
                        .service("undercurrent")
                        .has("domain") shouldBe false
                }
            }
        }

        describe("the features of a snapshot") {
            it("gives a flag with activation records in two environments one feature") {
                val answer =
                    featuresOf(
                        listOf(PLAN_RECORD, FLAG_RECORD, NONPROD_ACTIVATION, PROD_ACTIVATION)
                    )

                SchemaCheck.check(answer).shouldBeEmpty()
                answer.service("undercurrent").get("features") shouldBe
                    MAPPER.readTree(
                        """[{"name":"read-route","group":"cockpit","cells":{""" +
                            """"nonprod":{"cell":"active","since":"2026-12-16","reason":null},""" +
                            """"prod":{"cell":"not-proven","since":null,""" +
                            """"reason":"test unclear"}},""" +
                            """"asOf":"$LATER","subjectKey":"$READ_ROUTE_FLAG_KEY",""" +
                            """"lastChange":null,"aliases":[]}]"""
                    )
            }

            it("leaves out a flag that has no activation record") {
                val answer = featuresOf(listOf(PLAN_RECORD, FLAG_RECORD))

                answer.service("undercurrent").get("features").size() shouldBe 0
            }

            it("builds no feature while the feature cells flag is off") {
                val answer = snapshotOf(listOf(PLAN_RECORD, FLAG_RECORD, NONPROD_ACTIVATION))

                answer.service("undercurrent").get("features").size() shouldBe 0
            }

            it("counts an activation record in generatedAt with the feature cells flag off") {
                val answer = snapshotOf(listOf(PLAN_RECORD, FLAG_RECORD, NONPROD_ACTIVATION))

                answer.get("generatedAt").asString() shouldBe LATER
            }

            it("takes the newest activation record of each environment for the cell") {
                val answer =
                    featuresOf(
                        listOf(PLAN_RECORD, FLAG_RECORD, NONPROD_ACTIVATION, OLD_NONPROD_ACTIVATION)
                    )

                val feature = answer.service("undercurrent").get("features").single()
                feature.get("cells").size() shouldBe 1
                feature.get("cells").get("nonprod").get("cell").asString() shouldBe "active"
            }
        }
    })

private const val READ_ROUTE_FLAG_KEY = "undercurrent:flag:01JZ8Q3K5M7N9P2R4T6V8W0X2G"
private const val NONPROD_KEY = "undercurrent:activation:01JZ8Q3K5M7N9P2R4T6V8W0X2H"
private const val PROD_KEY = "undercurrent:activation:01JZ8Q3K5M7N9P2R4T6V8W0X2J"
private const val OLD_NONPROD_KEY = "undercurrent:activation:01JZ8Q3K5M7N9P2R4T6V8W0X2K"

private val FLAG_RECORD =
    latest(
        10,
        READ_ROUTE_FLAG_KEY,
        "flag",
        """{"name":"read-route","group":"cockpit","subjectKey":"$READ_ROUTE_FLAG_KEY",""" +
            """"lastChange":null,"aliases":[]}""",
    )

private val NONPROD_ACTIVATION =
    latest(
        11,
        NONPROD_KEY,
        "activation",
        """{"service":"undercurrent","feature":"read-route","env":"nonprod","cell":"active",""" +
            """"since":"2026-12-16","reason":null}""",
        LATER,
    )

private val PROD_ACTIVATION =
    latest(
        12,
        PROD_KEY,
        "activation",
        """{"service":"undercurrent","feature":"read-route","env":"prod","cell":"not-proven",""" +
            """"since":null,"reason":"test unclear"}""",
    )

private val OLD_NONPROD_ACTIVATION =
    latest(
        13,
        OLD_NONPROD_KEY,
        "activation",
        """{"service":"undercurrent","feature":"read-route","env":"nonprod","cell":"off",""" +
            """"since":null,"reason":null}""",
    )
