package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.ints.shouldBeGreaterThanOrEqual
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private val mapper = ObjectMapper()

private val laneFixtures: List<File> =
    File("../schema/fixtures/lanes").listFiles { file -> file.extension == "json" }!!.sorted()

private fun lane(name: String): ObjectNode =
    mapper.readTree(File("../schema/fixtures/lanes/$name.json")) as ObjectNode

private fun ObjectNode.firstWriter(): ObjectNode = get("writers").get(0) as ObjectNode

private fun largeLaneRecord(): ObjectNode =
    lane("lane-minimal").also { record ->
        val pulls = record.putArray("pulls")
        repeat(10) { i ->
            pulls.addObject().apply {
                put("title", "x".repeat(80))
                put("url", "https://github.com/corekraft/kore/pull/${8000 + i}")
                put("checks", "passing")
                put("waitingOn", "owner-main")
            }
        }
        val bench = record.putArray("bench")
        repeat(20) {
            bench.addObject().apply {
                put("row", "x".repeat(80))
                put("writers", 1)
                put("startMs", 1000)
                put("memoryMb", 100)
                put("outcome", "x".repeat(80))
            }
        }
    }

private fun String.isPointer(): Boolean = isEmpty() || startsWith("/")

class LaneRecordCheckTest :
    DescribeSpec({
        describe("LaneRecordCheck.check on the fixtures of schema/fixtures/lanes") {
            val accepted = laneFixtures.filter { it.name.startsWith("lane-") }
            val refused = laneFixtures.filter { it.name.startsWith("refused-lane-") }

            it("reads at least two accepted and three refused fixtures") {
                accepted.size shouldBeGreaterThanOrEqual 2
                refused.size shouldBeGreaterThanOrEqual 3
                (accepted + refused).size shouldBe laneFixtures.size
            }

            accepted.forEach { file ->
                it("accepts ${file.name}, as check.mjs does") {
                    LaneRecordCheck.check(mapper.readTree(file)).shouldBeEmpty()
                }
            }

            refused.forEach { file ->
                it("refuses ${file.name} with pointers only, as check.mjs does") {
                    val pointers = LaneRecordCheck.check(mapper.readTree(file))

                    pointers.shouldNotBeEmpty()
                    pointers.forEach { it.isPointer() shouldBe true }
                }
            }

            it("names the field now when its text holds a path") {
                LaneRecordCheck.check(lane("refused-lane-path")) shouldContainExactly listOf("/now")
            }

            it("names the field colour when the record carries an unknown field") {
                LaneRecordCheck.check(lane("refused-lane-unknown-field")) shouldContainExactly
                    listOf("/colour")
            }

            it("gives only the place of an unknown field with the text check flag on") {
                val record = lane("lane-agent-runtime")
                record.firstWriter().put("colour", "red")

                LaneRecordCheck.check(record, placesOnly = true) shouldContainExactly
                    listOf("/writers/0/<unknown-field>")
            }

            it("names the field goal when its text is one character over the limit") {
                LaneRecordCheck.check(lane("refused-lane-long-text")) shouldContainExactly
                    listOf("/goal")
            }
        }

        describe("LaneRecordCheck.check on a changed record") {
            it("refuses a missing required field and names that field") {
                val record = lane("lane-minimal")
                record.remove("goal")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/goal")
            }

            it("refuses a schema version other than the integer 1") {
                val record = lane("lane-minimal")
                record.put("schemaVersion", 2)

                LaneRecordCheck.check(record) shouldContainExactly listOf("/schemaVersion")
            }

            it("refuses a name that is not a slug") {
                val record = lane("lane-minimal")
                record.put("name", "Delivery Probe")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/name")
            }

            it("refuses a time that is not a UTC date-time") {
                val record = lane("lane-minimal")
                record.put("observedAt", "2026-02-30T10:00:00Z")
                record.put("lastActivityAt", "2026-12-21T10:00:00+01:00")

                LaneRecordCheck.check(record) shouldContainExactly
                    listOf("/observedAt", "/lastActivityAt")
            }

            it("refuses an empty text") {
                val record = lane("lane-minimal")
                record.put("now", "")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/now")
            }

            it("accepts a text of exactly 80 characters") {
                val record = lane("lane-minimal")
                record.put("goal", "x".repeat(80))

                LaneRecordCheck.check(record).shouldBeEmpty()
            }

            it("refuses a list over its cap and names the list") {
                val record = lane("lane-agent-runtime")
                val asks = record.get("asks") as tools.jackson.databind.node.ArrayNode
                repeat(5) { asks.add(asks.get(0)) }

                LaneRecordCheck.check(record) shouldContainExactly listOf("/asks")
            }

            it("refuses an unknown field inside a list item and names its place") {
                val record = lane("lane-agent-runtime")
                record.firstWriter().put("colour", "red")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/writers/0/colour")
            }

            it("refuses a word that the enum does not list") {
                val record = lane("lane-agent-runtime")
                record.firstWriter().put("state", "sleeping")
                (record.get("pulls").get(0) as ObjectNode).put("checks", "green")

                LaneRecordCheck.check(record) shouldContainExactly
                    listOf("/pulls/0/checks", "/writers/0/state")
            }

            it("refuses a pull url outside the repository") {
                val record = lane("lane-agent-runtime")
                (record.get("pulls").get(0) as ObjectNode).put(
                    "url",
                    "https://github.com/other/repo/pull/1",
                )

                LaneRecordCheck.check(record) shouldContainExactly listOf("/pulls/0/url")
            }

            it("refuses a negative count and a count that is not an integer") {
                val record = lane("lane-agent-runtime")
                (record.get("bench").get(0) as ObjectNode).put("writers", -1)
                (record.get("bench").get(1) as ObjectNode).put("startMs", 1.5)

                LaneRecordCheck.check(record) shouldContainExactly
                    listOf("/bench/0/writers", "/bench/1/startMs")
            }

            it("refuses null where the field is not nullable") {
                val record = lane("lane-agent-runtime")
                (record.get("bench").get(0) as ObjectNode).putNull("writers")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/bench/0/writers")
            }

            it(
                "refuses a record over 6144 bytes with the empty pointer when the limits flag is on"
            ) {
                LaneRecordCheck.check(largeLaneRecord(), laneLimits = true) shouldContainExactly
                    listOf("")
            }

            it("accepts a record over 6144 bytes and under 16 KiB when the limits flag is off") {
                LaneRecordCheck.check(largeLaneRecord(), laneLimits = false).shouldBeEmpty()
            }

            it("still refuses a record over 16 KiB when the limits flag is off") {
                val record = lane("lane-minimal")
                record.put("goal", "x".repeat(17000))

                LaneRecordCheck.check(record, laneLimits = false) shouldContainExactly listOf("")
            }

            it("refuses a record that is not an object") {
                LaneRecordCheck.check(mapper.readTree("[]")) shouldContainExactly listOf("")
            }
        }

        describe("LaneRecordCheck.check on a redaction string") {
            val tokenPrefix = "gh" + "p_"
            val keyHeader = "-----" + "BEGIN"

            it("refuses a token prefix in a text field and names only that field") {
                val record = lane("lane-agent-runtime")
                (record.get("asks").get(0) as ObjectNode).put("text", "Use ${tokenPrefix}abc")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/asks/0/text")
            }

            it("refuses a key header in a bench row") {
                val record = lane("lane-agent-runtime")
                (record.get("bench").get(0) as ObjectNode).put("outcome", "$keyHeader KEY")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/bench/0/outcome")
            }

            it("refuses a home path in a field that is not a text field, through Redaction") {
                val record = lane("lane-minimal")
                record.put("name", "/Users/someone")

                LaneRecordCheck.check(record) shouldContainExactly listOf("/name")
            }

            it("never returns a value in a refusal") {
                val record = lane("lane-agent-runtime")
                (record.get("asks").get(0) as ObjectNode).put(
                    "text",
                    "Use ${tokenPrefix}secretvalue",
                )
                record.firstWriter().put("state", "sleeping-value")
                record.put("goal", "x".repeat(81))

                val joined = LaneRecordCheck.check(record).joinToString("\n")

                joined shouldNotContain "secretvalue"
                joined shouldNotContain "sleeping-value"
                joined shouldNotContain "xxx"
            }

            it("never returns the name of an unknown field that holds a redaction string") {
                val record = lane("lane-minimal")
                record.put("/home/agent/${tokenPrefix}keyname", "red")
                record.putObject("extra").put("/home/agent/nested", "red")

                val pointers = LaneRecordCheck.check(record)

                pointers.shouldNotBeEmpty()
                pointers.joinToString("\n").let {
                    it shouldNotContain "agent"
                    it shouldNotContain "keyname"
                    it shouldNotContain "nested"
                }
            }
        }
    })
