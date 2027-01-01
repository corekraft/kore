package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.types.shouldBeInstanceOf
import java.io.File
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

private fun allWell(): ObjectNode = fixtureSnapshot("all-well")

private fun fixtureSnapshot(name: String): ObjectNode =
    ObjectMapper().readTree(File("../schema/fixtures/$name.json")) as ObjectNode

private fun laneFixture(name: String): ObjectNode =
    ObjectMapper().readTree(File("../schema/fixtures/lane/$name.json")) as ObjectNode

private class RecordingAppender(private val answer: AppendResult = AppendResult.Appended) :
    RecordAppender {
    val posts = mutableListOf<SnapshotPost>()

    override fun append(post: SnapshotPost): AppendResult {
        posts += post
        return answer
    }
}

private fun JsonNode.withServiceName(name: String): JsonNode =
    (this as ObjectNode).also { (it.get("services").get(0) as ObjectNode).put("name", name) }

class IngestRouteTest :
    DescribeSpec({
        describe("IngestRoute.post") {
            it("hands a valid snapshot to the appender once and answers 202") {
                val appender = RecordingAppender()
                val result = IngestRoute(appender).post(allWell())

                result shouldBe IngestResult.Appended
                result.httpStatus shouldBe 202
                appender.posts shouldHaveSize 1
            }

            it(
                "hands the valid snapshot to the appender unchanged, so the route keeps no copy of its own"
            ) {
                val appender = RecordingAppender()
                val snapshot = allWell()

                IngestRoute(appender).post(snapshot)

                appender.posts.single().json shouldBe snapshot
            }

            it(
                "refuses a snapshot the schema check rejects with 422 and does not hand it to the appender"
            ) {
                val snapshot = allWell().apply { put("colour", "red") }
                val appender = RecordingAppender()

                val result = IngestRoute(appender).post(snapshot)

                result.httpStatus shouldBe 422
                (result as IngestResult.Invalid).errors.single() shouldContain "colour"
                appender.posts.shouldBeEmpty()
            }

            it(
                "refuses a snapshot the redaction check rejects with 422 and does not hand it to the appender"
            ) {
                val snapshot = allWell().withServiceName("/home/agent/plan.md")
                val appender = RecordingAppender()

                val result = IngestRoute(appender).post(snapshot)

                result shouldBe IngestResult.Redacted(listOf("/services/0/name"))
                result.httpStatus shouldBe 422
                appender.posts.shouldBeEmpty()
            }

            it(
                "hands a snapshot with products and a service domain to the appender and answers 202"
            ) {
                val appender = RecordingAppender()
                val result = IngestRoute(appender).post(fixtureSnapshot("products"))

                result shouldBe IngestResult.Appended
                result.httpStatus shouldBe 202
                appender.posts shouldHaveSize 1
            }

            it(
                "refuses a product whose name holds a home-directory path with 422 and does not hand it to the appender"
            ) {
                val appender = RecordingAppender()

                val result = IngestRoute(appender).post(fixtureSnapshot("refused-product-path"))

                result shouldBe IngestResult.Redacted(listOf("/products/0/name"))
                result.httpStatus shouldBe 422
                appender.posts.shouldBeEmpty()
            }

            it(
                "hands a lane with domains, capabilities and unassigned agents to the appender and answers 202"
            ) {
                val appender = RecordingAppender()

                val result = IngestRoute(appender).post(laneFixture("lane-capabilities"))

                result shouldBe IngestResult.Appended
                result.httpStatus shouldBe 202
                appender.posts shouldHaveSize 1
            }

            it(
                "redacts a lane agent whose name holds a home-directory path with 422 " +
                    "when the lane rules flag is off, and does not hand it to the appender"
            ) {
                val appender = RecordingAppender()

                val result = IngestRoute(appender).post(laneFixture("refused-lane-agent-name"))

                result shouldBe
                    IngestResult.Redacted(
                        listOf("/products/0/lane/domains/0/capabilities/0/agents/0/name")
                    )
                result.httpStatus shouldBe 422
                appender.posts.shouldBeEmpty()
            }

            it(
                "refuses a lane agent whose name holds a home-directory path with 422 " +
                    "when the lane rules flag is on, and does not hand it to the appender"
            ) {
                val appender = RecordingAppender()
                val flagOn = IngestRoute(appender, onNames = { setOf(LANE_RULES_FLAG) })

                val result = flagOn.post(laneFixture("refused-lane-agent-name"))

                result shouldBe
                    IngestResult.Invalid(
                        listOf(
                            "FIELD_INVALID: snapshot.products[0].lane.domains[0].capabilities[0]" +
                                ".agents[0].name must start with a letter or digit, then letters, " +
                                "digits, dots, underscores or hyphens, with no run of 20 hex " +
                                "characters and no GitHub token prefix."
                        )
                    )
                result.httpStatus shouldBe 422
                appender.posts.shouldBeEmpty()
            }

            it("answers 422 with the appender's reason when the appender refuses the post") {
                val appender =
                    RecordingAppender(AppendResult.Refused("a record with this key exists"))

                val result = IngestRoute(appender).post(allWell())

                result shouldBe IngestResult.Refused("a record with this key exists")
                result.httpStatus shouldBe 422
            }

            it("answers 503 and carries the reason when the appender cannot store the post") {
                val result =
                    IngestRoute(RecordingAppender(AppendResult.Unavailable("records are off")))
                        .post(allWell())

                result shouldBe IngestResult.Unavailable("records are off")
                result.httpStatus shouldBe 503
            }
        }

        describe("RecordAppender") {
            it("gives the appender no method that could overwrite an earlier record") {
                RecordAppender::class.java.declaredMethods.map { it.name }.toSet() shouldBe
                    setOf("append")
            }
        }

        describe("IngestRoute and the stricter text check") {
            it("stores the snapshot and reports the field, with the flag off") {
                val appender = RecordingAppender()
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }
                val snapshot = allWell().withServiceName("read [/invented]")

                IngestRoute(appender, check).post(snapshot) shouldBe IngestResult.Appended

                appender.posts shouldHaveSize 1
                lines.single() shouldEndWith "snapshot, field services, rule path-start, count 1."
            }

            it(
                "answers a body that the schema check refuses with its errors, and reports nothing"
            ) {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }

                for (body in listOf("""["/invented"]""", """{"":"/invented"}""")) {
                    val result =
                        IngestRoute(RecordingAppender(), check).post(ObjectMapper().readTree(body))

                    result.shouldBeInstanceOf<IngestResult.Invalid>()
                }

                lines.shouldBeEmpty()
            }

            it("names no unknown field, with the flag on") {
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val snapshot = allWell().apply { put("colour", "red") }

                val result = IngestRoute(RecordingAppender(), check).post(snapshot)

                (result as IngestResult.Invalid).errors.single() shouldNotContain "colour"
            }

            it("refuses the snapshot and says how to fix it, with the flag on") {
                val appender = RecordingAppender()
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val snapshot = allWell().withServiceName("read [/invented]")

                IngestRoute(appender, check).post(snapshot) shouldBe
                    IngestResult.Redacted(listOf("/services/0/name"), REWORD_ANSWER)

                appender.posts.shouldBeEmpty()
            }
        }

        describe("IngestRoute.post with a platform card that no plan names") {
            it(
                "refuses a card whose name holds a home-directory path with 422 and stores nothing"
            ) {
                val appender = RecordingAppender()
                val snapshot = allWell().withPlatformCard(name = "/home/agent/card")

                val result = IngestRoute(appender).post(snapshot)

                result shouldBe IngestResult.Redacted(listOf("/services/1/name"))
                result.httpStatus shouldBe 422
                appender.posts.shouldBeEmpty()
            }

            it(
                "refuses a card whose feature holds a home-directory path with 422 and stores nothing"
            ) {
                val appender = RecordingAppender()
                val snapshot =
                    allWell().withPlatformCard(name = "Flagger", feature = "/home/agent/f")

                val result = IngestRoute(appender).post(snapshot)

                result shouldBe IngestResult.Redacted(listOf("/services/1/features/0/name"))
                appender.posts.shouldBeEmpty()
            }

            it("refuses a card with an e-mail sign in its name when the text check is on") {
                val appender = RecordingAppender()
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val snapshot = allWell().withPlatformCard(name = "Flagger for someone@example")

                val result = IngestRoute(appender, check).post(snapshot)

                (result as IngestResult.Redacted).pointers shouldBe listOf("/services/1/name")
                appender.posts.shouldBeEmpty()
            }
        }
    })

private fun ObjectNode.withPlatformCard(
    name: String,
    feature: String = "new-search",
): ObjectNode = also {
    val card =
        ObjectMapper()
            .readTree(
                """{"name":"$name","ideas":[],"features":[{"name":"$feature","group":null,""" +
                    """"cells":{"kore-nonprod":{"cell":"off","since":null,"reason":null}},""" +
                    """"asOf":"2026-12-16T10:00:00Z","subjectKey":"flagger:flag:new-search",""" +
                    """"lastChange":null,"aliases":[]}],"uptime":{"kore-nonprod":{"state":"unknown",""" +
                    """"lastRecord":null,"strip":[],"worstDay":null,"deploys":null,""" +
                    """"asOf":"2026-12-16T10:00:00Z"}}}"""
            )
    (it.get("services") as ArrayNode).add(card)
}
