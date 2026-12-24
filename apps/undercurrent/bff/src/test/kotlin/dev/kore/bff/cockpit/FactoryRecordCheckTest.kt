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
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

private val mapper = ObjectMapper()

private val factoryFixtures: List<File> =
    File("../schema/fixtures/factory").listFiles { file -> file.extension == "json" }!!.sorted()

private fun factory(name: String): ObjectNode =
    mapper.readTree(File("../schema/fixtures/factory/$name.json")) as ObjectNode

private fun ObjectNode.section(name: String): ObjectNode = get(name) as ObjectNode

private fun ObjectNode.firstOwner(): ObjectNode = (get("owner") as ArrayNode).get(0) as ObjectNode

private fun String.isPointer(): Boolean = isEmpty() || startsWith("/")

class FactoryRecordCheckTest :
    DescribeSpec({
        describe("FactoryRecordCheck.check on the fixtures of schema/fixtures/factory") {
            val accepted = factoryFixtures.filter { it.name.startsWith("factory-") }
            val refused = factoryFixtures.filter { it.name.startsWith("refused-factory-") }

            it("reads at least three accepted and three refused fixtures") {
                accepted.size shouldBeGreaterThanOrEqual 3
                refused.size shouldBeGreaterThanOrEqual 3
                (accepted + refused).size shouldBe factoryFixtures.size
            }

            accepted.forEach { file ->
                it("accepts ${file.name}, as check.mjs does") {
                    FactoryRecordCheck.check(mapper.readTree(file)).shouldBeEmpty()
                }
            }

            refused.forEach { file ->
                it("refuses ${file.name} with pointers only, as check.mjs does") {
                    val pointers = FactoryRecordCheck.check(mapper.readTree(file))

                    pointers.shouldNotBeEmpty()
                    pointers.forEach { it.isPointer() shouldBe true }
                }
            }

            it("names the text of the first owner item when it holds a path") {
                FactoryRecordCheck.check(factory("refused-factory-path")) shouldContainExactly
                    listOf("/owner/0/text")
            }

            it("names the field colour when the record carries an unknown field") {
                FactoryRecordCheck.check(
                    factory("refused-factory-unknown-field")
                ) shouldContainExactly listOf("/colour")
            }

            it("names the field release when its text is one character over the limit") {
                FactoryRecordCheck.check(factory("refused-factory-long-text")) shouldContainExactly
                    listOf("/release")
            }
        }

        describe("FactoryRecordCheck.check on a changed record") {
            it("refuses a missing required field and names that field") {
                val record = factory("factory-minimal")
                record.remove("totals")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/totals")
            }

            it("refuses a missing field inside main and names its place") {
                val record = factory("factory-minimal")
                record.section("main").remove("checkedAt")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/main/checkedAt")
            }

            it("refuses a schema version other than the integer 1") {
                val record = factory("factory-minimal")
                record.put("schemaVersion", 2)

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/schemaVersion")
            }

            it("refuses a main state and an environment state that the enum does not list") {
                val record = factory("factory-minimal")
                record.section("main").put("state", "yellow")
                record.section("envs").put("prod", "degraded")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/main/state", "/envs/prod")
            }

            it("refuses a run id that is not digits, and accepts null") {
                val record = factory("factory-all-well")
                record.section("main").put("fullRun", "run-1")
                record.section("main").putNull("pushRun")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/main/fullRun")
            }

            it("refuses a run id of 21 digits and accepts one of 20") {
                val record = factory("factory-all-well")
                record.section("main").put("fullRun", "1".repeat(20))
                record.section("main").put("pushRun", "1".repeat(21))

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/main/pushRun")
            }

            it("refuses a run address of another host or repository, and names it") {
                val record = factory("factory-all-well")
                val run = record.section("main").get("fullRunUrl").stringValue()
                record.section("main").put("fullRunUrl", run.replace("github.com", "example.com"))
                record.section("main").put("pushRunUrl", run.replace("/kore/", "/other/"))

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/main/fullRunUrl", "/main/pushRunUrl")
            }

            it("accepts a null run address and refuses a main without the address fields") {
                val record = factory("factory-all-well")
                record.section("main").putNull("fullRunUrl")
                record.section("main").remove("pushRunUrl")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/main/pushRunUrl")
            }

            it("names the address of each refused run address fixture") {
                FactoryRecordCheck.check(
                    factory("refused-factory-run-url-other-host")
                ) shouldContainExactly listOf("/main/fullRunUrl")
                FactoryRecordCheck.check(
                    factory("refused-factory-run-url-other-repo")
                ) shouldContainExactly listOf("/main/pushRunUrl")
            }

            it("refuses a head that is not 8 lowercase hex characters") {
                val record = factory("factory-all-well")
                record.section("main").put("headSha", "1C0BDE3F")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/main/headSha")
            }

            it("refuses a time that is not a UTC date-time") {
                val record = factory("factory-minimal")
                record.put("observedAt", "2026-02-30T10:00:00Z")
                record.section("main").put("checkedAt", "2026-12-21T10:00:00+01:00")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/observedAt", "/main/checkedAt")
            }

            it(
                "refuses a completion time of the full run or the push run that is not a UTC date-time"
            ) {
                val record = factory("factory-old-full-run")
                record.section("main").put("pushRunCompletedAt", "2026-12-21T18:20:00+01:00")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/main/pushRunCompletedAt")
            }

            it("accepts a null completion time, and a main with neither completion time") {
                val record = factory("factory-all-well")
                record.section("main").putNull("fullRunCompletedAt")

                FactoryRecordCheck.check(record).shouldBeEmpty()
                FactoryRecordCheck.check(factory("factory-all-well")).shouldBeEmpty()
            }

            it("refuses an empty release and an empty owner text") {
                val record = factory("factory-all-well")
                record.put("release", "")
                record.firstOwner().put("text", "")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/release", "/owner/0/text")
            }

            it("accepts a text of exactly 80 characters and a null release") {
                val record = factory("factory-all-well")
                record.firstOwner().put("text", "xxxxxxxxx ".repeat(8))
                record.putNull("release")

                FactoryRecordCheck.check(record).shouldBeEmpty()
            }

            it("refuses an at sign in a text, so an email address never gets in") {
                val record = factory("factory-all-well")
                record.put("release", "0.82.0 by someone@example.com")
                record.firstOwner().put("text", "Ask @someone")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/release", "/owner/0/text")
            }

            it(
                "refuses an owner url outside the repository, and accepts an issue, a pull and null"
            ) {
                val record = factory("factory-all-well")
                val owner = record.get("owner") as ArrayNode
                (owner.get(0) as ObjectNode).put("url", "https://github.com/other/repo/issues/1")
                (owner.get(1) as ObjectNode).put("url", "https://github.com/corekraft/kore/pull/7")
                (owner.get(2) as ObjectNode).putNull("url")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/owner/0/url")
            }

            it("refuses an owner url that is not an issue or pull, or has a suffix") {
                val record = factory("factory-all-well")
                val owner = record.get("owner") as ArrayNode
                (owner.get(0) as ObjectNode).put(
                    "url",
                    "https://github.com/corekraft/kore/actions/1",
                )
                (owner.get(1) as ObjectNode).put(
                    "url",
                    "https://github.com/corekraft/kore/pull/7/files",
                )

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/owner/0/url", "/owner/1/url")
            }

            it("refuses an owner item that carries no url field") {
                val record = factory("factory-all-well")
                record.firstOwner().remove("url")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/owner/0/url")
            }

            it("refuses more than 10 owner items and names the list") {
                val record = factory("factory-all-well")
                val owner = record.get("owner") as ArrayNode
                repeat(8) { owner.add(owner.get(0)) }

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/owner")
            }

            it("accepts 10 owner items, 20 tiers and 4 terminals") {
                val record = factory("factory-all-well")
                val owner = record.get("owner") as ArrayNode
                val tiers = record.section("totals").get("ticketsByTier") as ArrayNode
                val terminals = record.section("totals").get("terminals") as ArrayNode
                repeat(7) { owner.add(owner.get(0)) }
                repeat(17) { tiers.add(tiers.get(0)) }
                repeat(2) { terminals.add(terminals.get(0)) }

                FactoryRecordCheck.check(record).shouldBeEmpty()
            }

            it("refuses 21 tiers and 5 terminals and names each list") {
                val record = factory("factory-all-well")
                val tiers = record.section("totals").get("ticketsByTier") as ArrayNode
                val terminals = record.section("totals").get("terminals") as ArrayNode
                repeat(18) { tiers.add(tiers.get(0)) }
                repeat(3) { terminals.add(terminals.get(0)) }

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/totals/ticketsByTier", "/totals/terminals")
            }

            it("refuses a tier or a host that is not a slug") {
                val record = factory("factory-all-well")
                val totals = record.section("totals")
                ((totals.get("ticketsByTier") as ArrayNode).get(0) as ObjectNode).put(
                    "tier",
                    "Now 1",
                )
                ((totals.get("terminals") as ArrayNode).get(0) as ObjectNode).put(
                    "host",
                    "kore agent runner",
                )

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/totals/ticketsByTier/0/tier", "/totals/terminals/0/host")
            }

            it("refuses a negative count and a count that is not an integer") {
                val record = factory("factory-all-well")
                val totals = record.section("totals")
                totals.put("openPulls", -1)
                totals.put("merged24h", 1.5)
                ((totals.get("terminals") as ArrayNode).get(0) as ObjectNode).putNull("live")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/totals/openPulls", "/totals/merged24h", "/totals/terminals/0/live")
            }

            it("refuses an unknown field inside a section and inside a list item") {
                val record = factory("factory-all-well")
                record.section("main").put("colour", "red")
                record.firstOwner().put("colour", "red")

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/main/colour", "/owner/0/colour")
            }

            it("refuses a record over 16 KiB with the empty pointer") {
                val record = factory("factory-all-well")
                val owner = record.get("owner") as ArrayNode
                repeat(300) { owner.add(owner.get(0)) }

                FactoryRecordCheck.check(record) shouldContainExactly listOf("")
            }

            it("refuses a record that is not an object") {
                FactoryRecordCheck.check(mapper.readTree("[]")) shouldContainExactly listOf("")
            }
        }

        describe("FactoryRecordCheck.check on a redaction string") {
            val tokenPrefix = "gh" + "p_"
            val keyHeader = "-----" + "BEGIN"

            it("refuses a token prefix in an owner text and names only that field") {
                val record = factory("factory-all-well")
                record.firstOwner().put("text", "Use ${tokenPrefix}abc")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/owner/0/text")
            }

            it("refuses a key header in the release") {
                val record = factory("factory-all-well")
                record.put("release", "$keyHeader KEY")

                FactoryRecordCheck.check(record) shouldContainExactly listOf("/release")
            }

            it("refuses a path in a text wherever it starts") {
                textsWithAPathStart.forEach { text ->
                    val record = factory("factory-all-well")
                    record.firstOwner().put("text", text)
                    record.put("release", text)

                    FactoryRecordCheck.check(record) shouldContainExactly
                        listOf("/release", "/owner/0/text")
                }
            }

            it("refuses a home path in a field that is not a text field, through Redaction") {
                val record = factory("factory-minimal")
                (record.section("totals").get("terminals") as ArrayNode).add(
                    mapper
                        .createObjectNode()
                        .put("host", "/Users/someone")
                        .put("live", 1)
                        .put("working", 0)
                )

                FactoryRecordCheck.check(record) shouldContainExactly
                    listOf("/totals/terminals/0/host")
            }

            it("never returns a value in a refusal") {
                val record = factory("factory-all-well")
                record.firstOwner().put("text", "Use ${tokenPrefix}secretvalue")
                record.section("main").put("state", "sleeping-value")
                record.put("release", "x".repeat(81))

                val joined = FactoryRecordCheck.check(record).joinToString("\n")

                joined shouldNotContain "secretvalue"
                joined shouldNotContain "sleeping-value"
                joined shouldNotContain "xxx"
            }

            it(
                "never returns the name of an unknown field that holds a redaction string or an at sign"
            ) {
                val record = factory("factory-minimal")
                record.put("/home/agent/${tokenPrefix}keyname", "red")
                record.put("someone@example.com", "red")
                record.putObject("extra").put("/home/agent/nested", "red")

                val pointers = FactoryRecordCheck.check(record)

                pointers.shouldNotBeEmpty()
                pointers.joinToString("\n").let {
                    it shouldNotContain "agent"
                    it shouldNotContain "keyname"
                    it shouldNotContain "nested"
                    it shouldNotContain "someone"
                    it shouldNotContain "example"
                }
            }
        }
    })
