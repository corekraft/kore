package dev.kore.bff.cockpit

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.ints.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import java.time.Instant
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()
private const val FLAGS_WITH_LANE_SUBJECTS =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lane-subjects":true}"""
private const val FLAGS_WITH_LANES_AND_LANE_SUBJECTS =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true,""" +
        """"undercurrent.cockpit-lane-subjects":true}"""
private const val FLAGS_WITH_LANES_ONLY =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true}"""
private const val FLAGS_WITH_LANES_LANE_SUBJECTS_AND_SANDBOXES =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true,""" +
        """"undercurrent.cockpit-lane-subjects":true,"undercurrent.cockpit-sandboxes":true}"""
private const val UNDERCURRENT_TICKET = "https://github.com/corekraft/kore/issues/8708"
private const val AGENT_RUNTIME_TICKET = "https://github.com/corekraft/kore/issues/9001"
private const val STORED_AT = "2026-12-28T09:00:00Z"
private const val PLAN_KEY = "undercurrent:plan:01JZ8Q3K5M7N9P2R4T6V8W0X2B"

private const val PLAN_BODY =
    """{"service":"undercurrent","purpose":"ship","source":{"file":"plan.md","version":"1"},""" +
        """"stepKeys":[]}"""

private fun registrationBody(
    product: String,
    ticket: String,
): String =
    """{"schemaVersion":1,"kind":"lane","product":"$product","observedAt":"$STORED_AT",""" +
        """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":3},""" +
        """"requests":[{"key":"lanes-requests-1","title":"Ship the lane row","link":"$ticket",""" +
        """"station":"specced","spendCents":null,"currency":null,"band":"normal","sign":"ok"}]}"""

private fun registration(
    id: Long,
    product: String,
    ticket: String,
): LatestRecord =
    LatestRecord(
        id,
        "registration/lane/$product",
        "lane",
        MAPPER.readTree(registrationBody(product, ticket)),
        Instant.parse(STORED_AT),
    )

private fun handPostedLane(
    id: Long,
    goal: String = "ship",
): LatestRecord =
    LatestRecord(
        id,
        "lane:undercurrent-lead",
        "lane",
        MAPPER.readTree("""{"name":"undercurrent-lead","goal":"$goal"}"""),
        Instant.parse(STORED_AT),
    )

private fun planRecord(): LatestRecord =
    LatestRecord(1, PLAN_KEY, "plan", MAPPER.readTree(PLAN_BODY), Instant.parse(STORED_AT))

private fun workingSandbox(): LatestRecord =
    LatestRecord(
        9,
        "registration/sandbox/undercurrent/sandbox-rows-1",
        "sandbox",
        MAPPER.readTree(
            """{"schemaVersion":1,"kind":"sandbox","observedAt":"$STORED_AT",""" +
                """"product":"undercurrent","lane":"sandbox-rows","sandbox":"sandbox-rows-1",""" +
                """"state":"working","workItem":{"link":"$UNDERCURRENT_TICKET"}}"""
        ),
        Instant.parse(STORED_AT),
    )

private class StoredRecordsView(private val records: List<LatestRecord>) : LatestView {
    override fun read(): Latest = Latest(records, Instant.parse(STORED_AT))
}

private fun answerBytes(
    records: List<LatestRecord>,
    flags: String,
): ByteArray =
    MockMvcBuilders.standaloneSetup(
            SnapshotController(StoredRecordsView(records), FlagStates { flags }) {
                Instant.parse("2026-12-28T09:30:00Z")
            }
        )
        .build()
        .perform(get(SNAPSHOT_PATH))
        .andReturn()
        .response
        .contentAsByteArray

private fun answer(
    records: List<LatestRecord>,
    flags: String,
): JsonNode = MAPPER.readTree(answerBytes(records, flags))

private const val BYTE_CAP = 65_536
private const val REQUESTS_PER_LARGE_REPORT = 60

private fun largeRegistration(
    id: Long,
    product: String,
): LatestRecord {
    val request =
        """{"key":"lanes-requests-1","title":"${"t".repeat(100)}","link":"$UNDERCURRENT_TICKET",""" +
            """"station":"specced","spendCents":null,"currency":null,"band":"normal","sign":"ok"}"""
    val requests = List(REQUESTS_PER_LARGE_REPORT) { request }.joinToString(",")
    val body =
        """{"schemaVersion":1,"kind":"lane","product":"$product","observedAt":"$STORED_AT",""" +
            """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":3},""" +
            """"requests":[$requests]}"""
    return LatestRecord(
        id,
        "registration/lane/$product",
        "lane",
        MAPPER.readTree(body),
        Instant.parse(STORED_AT),
    )
}

private fun goalThatFillsTheCap(): String =
    "g"
        .repeat(
            BYTE_CAP - answerBytes(listOf(handPostedLane(7, goal = "")), FLAGS_WITH_LANES_ONLY).size
        )

private fun handLane(
    id: Long,
    name: String,
): LatestRecord =
    LatestRecord(
        id,
        "lane:$name",
        "lane",
        MAPPER.readTree("""{"name":"$name","goal":"ship"}"""),
        Instant.parse(STORED_AT),
    )

class SnapshotLaneSubjectsTest :
    DescribeSpec({
        describe("GET /api/cockpit/snapshot with the lane subjects flag") {
            it(
                "answers laneSubjects with the newest stored report of each product, ordered by product"
            ) {
                val records =
                    listOf(
                        registration(8, "undercurrent", UNDERCURRENT_TICKET),
                        registration(9, "agent-runtime", AGENT_RUNTIME_TICKET),
                        handPostedLane(7),
                    )

                val products =
                    answer(records, FLAGS_WITH_LANE_SUBJECTS).get("laneSubjects").toList().map {
                        it.path("product").asString()
                    }

                products shouldBe listOf("agent-runtime", "undercurrent")
            }

            it(
                "answers each lane subject as its report was stored, with its stations and its ticket link"
            ) {
                val records = listOf(registration(8, "undercurrent", UNDERCURRENT_TICKET))

                val subject = answer(records, FLAGS_WITH_LANE_SUBJECTS).get("laneSubjects").single()

                subject shouldBe
                    MAPPER.readTree(registrationBody("undercurrent", UNDERCURRENT_TICKET))
            }

            it("leaves laneSubjects out of the answer while the lane subjects flag is off") {
                val records =
                    listOf(planRecord(), registration(8, "undercurrent", UNDERCURRENT_TICKET))

                answer(records, FLAGS_WITH_LANES_ONLY).has("laneSubjects") shouldBe false
            }

            it(
                "answers an empty laneSubjects list with the flag on while no lane subject is stored"
            ) {
                val records = listOf(planRecord(), handPostedLane(7))

                answer(records, FLAGS_WITH_LANE_SUBJECTS).get("laneSubjects").size() shouldBe 0
            }

            it(
                "leaves a stored lane subject out of lanes, and keeps the hand-posted lane in lanes"
            ) {
                val records =
                    listOf(
                        planRecord(),
                        registration(8, "undercurrent", UNDERCURRENT_TICKET),
                        handPostedLane(7),
                    )

                val lanes =
                    answer(records, FLAGS_WITH_LANES_AND_LANE_SUBJECTS).get("lanes").toList().map {
                        it.get("name").asString()
                    }

                lanes shouldBe listOf("undercurrent-lead")
            }

            it(
                "keeps the answer inside 65536 bytes with large lane subjects, and counts the subjects it leaves out"
            ) {
                val records = (1..6).map { largeRegistration(it.toLong(), "product-$it") }

                val bytes = answerBytes(records, FLAGS_WITH_LANE_SUBJECTS)
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                val shown = answer.get("laneSubjects").size()
                shown shouldBeGreaterThan 0
                shown + answer.get("laneSubjectsLeftOut").intValue() shouldBe 6
            }

            it(
                "gives every hand-posted lane its place before the lane subjects, with large lane subjects"
            ) {
                val records =
                    (1..6).map { largeRegistration(it.toLong(), "product-$it") } +
                        (1..3).map { handLane(100L + it, "lane-$it") }

                val bytes = answerBytes(records, FLAGS_WITH_LANES_AND_LANE_SUBJECTS)
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.get("lanes").size() shouldBe 3
                answer.has("lanesLeftOut") shouldBe false
                answer.get("laneSubjects").size() +
                    answer.get("laneSubjectsLeftOut").intValue() shouldBe 6
            }

            it("leaves laneSubjectsLeftOut out while every lane subject fits") {
                val records = listOf(registration(8, "undercurrent", UNDERCURRENT_TICKET))

                answer(records, FLAGS_WITH_LANE_SUBJECTS).has("laneSubjectsLeftOut") shouldBe false
            }

            it(
                "keeps the answer inside 65536 bytes when the hand-posted lanes fill the cap, " +
                    "and still counts each lane subject"
            ) {
                val records =
                    listOf(
                        handPostedLane(7, goal = goalThatFillsTheCap()),
                        registration(8, "undercurrent", UNDERCURRENT_TICKET),
                    )

                val bytes = answerBytes(records, FLAGS_WITH_LANES_AND_LANE_SUBJECTS)
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.get("lanes").size() + answer.path("lanesLeftOut").asInt() shouldBe 1
                answer.get("laneSubjects").size() +
                    answer.path("laneSubjectsLeftOut").asInt() shouldBe 1
            }

            it(
                "keeps the answer inside 65536 bytes when the lanes fill the cap with the sandboxes flag on, " +
                    "and still shows the sandboxes block"
            ) {
                val withoutGoal = listOf(planRecord(), handPostedLane(7, goal = ""))
                val fill =
                    BYTE_CAP - answerBytes(withoutGoal, FLAGS_WITH_LANES_AND_LANE_SUBJECTS).size
                val records =
                    listOf(
                        planRecord(),
                        handPostedLane(7, goal = "g".repeat(fill)),
                        workingSandbox(),
                    )

                val bytes = answerBytes(records, FLAGS_WITH_LANES_LANE_SUBJECTS_AND_SANDBOXES)
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual BYTE_CAP
                answer.path("sandboxes").path("total").asInt() shouldBe 1
            }

            it("keeps a hand-posted lane that fills the cap while the lane subjects flag is off") {
                val bytes =
                    answerBytes(
                        listOf(handPostedLane(7, goal = goalThatFillsTheCap())),
                        FLAGS_WITH_LANES_ONLY,
                    )
                val answer = MAPPER.readTree(bytes)

                bytes.size shouldBe BYTE_CAP
                answer.get("lanes").size() shouldBe 1
                answer.has("lanesLeftOut") shouldBe false
            }
        }
    })
