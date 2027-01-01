package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private fun fixture(name: String): ObjectNode =
    ObjectMapper().readTree(File("../schema/fixtures/$name.json")) as ObjectNode

private fun ObjectNode.firstIdea(): ObjectNode =
    (get("services").get(0).get("ideas").get(0)) as ObjectNode

class SchemaCheckTest :
    DescribeSpec({
        describe("SchemaCheck.check") {
            it("refuses a snapshot with an unknown field and names that field") {
                val errors = SchemaCheck.check(fixture("refused-unknown-field"))

                errors.single() shouldContain "colour"
            }

            it("gives only the place of an unknown field with the text check flag on") {
                val snapshot = fixture("refused-unknown-field")

                val errors = SchemaCheck.check(snapshot, placesOnly = true)

                errors.single() shouldContain "has an unknown field. Remove each field"
                errors.single() shouldNotContain "colour"
            }

            it("names an environment key that is not a slug while the flag is off") {
                val snapshot = fixture("all-well")
                (snapshot.get("services").get(0).get("uptime") as ObjectNode).put("Bad Key", "x")

                SchemaCheck.check(snapshot).joinToString() shouldContain ".uptime.Bad Key"
            }

            it("gives the place of an environment key that is not a slug with the flag on") {
                val snapshot = fixture("all-well")
                (snapshot.get("services").get(0).get("uptime") as ObjectNode).put("Bad Key", "x")

                val errors = SchemaCheck.check(snapshot, placesOnly = true).joinToString()

                errors shouldContain ".uptime.<key "
                errors shouldNotContain "Bad Key"
            }

            it("refuses a snapshot whose idea stage is not allowed and names the value") {
                val snapshot = fixture("all-well")
                snapshot.firstIdea().put("stage", "bogus")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldContain "bogus"
            }

            it("accepts the all-well fixture with no error") {
                SchemaCheck.check(fixture("all-well")).shouldBeEmpty()
            }

            it("refuses a snapshot that lacks a required field and names that field") {
                val snapshot = fixture("all-well")
                snapshot.firstIdea().remove("goal")

                val errors = SchemaCheck.check(snapshot)

                errors shouldHaveSize 1
                errors.single() shouldContain "goal"
            }

            it(
                "accepts a snapshot whose mandates section holds the fields of the layout, with a release"
            ) {
                SchemaCheck.check(withMandates(mandateSection())).shouldBeEmpty()
            }

            it("accepts a snapshot with no mandates section") {
                SchemaCheck.check(fixture("all-well")).shouldBeEmpty()
            }

            it("refuses a mandate with a field the layout does not name, and does not name it") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("colour", "red")

                val errors = SchemaCheck.check(withMandates(section))

                errors.single() shouldContain "an unknown field whose name is not shown"
                errors.single() shouldNotContain "colour"
            }

            it("refuses a mandates section that is not a list of mandates") {
                val errors = SchemaCheck.check(withMandates(ObjectMapper().createObjectNode()))

                errors.single() shouldContain "mandates"
            }

            it("accepts a snapshot with a products section and a domain on each service") {
                SchemaCheck.check(fixture("products")).shouldBeEmpty()
            }

            it("refuses a product with a field the layout does not name, and names that field") {
                val snapshot = fixture("products")
                (snapshot.get("products").get(0) as ObjectNode).put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0] has an unknown field `colour`. The layout allows: slug, name, domains, lane."
            }

            it("refuses a product that lacks the lane field and names that field") {
                val snapshot = fixture("products")
                (snapshot.get("products").get(0) as ObjectNode).remove("lane")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0] is missing the required field `lane`."
            }

            it("accepts a lane with domains, capabilities and unassigned agents") {
                SchemaCheck.check(fixture("lane/lane-capabilities")).shouldBeEmpty()
            }

            it("accepts a lane with no domains and no unassigned agents") {
                val snapshot = fixture("lane/lane-capabilities")
                val lane = snapshot.get("products").get(0).get("lane") as ObjectNode
                lane.remove("domains")
                lane.remove("unassigned")

                SchemaCheck.check(snapshot).shouldBeEmpty()
            }

            it("refuses a lane field the layout does not name and names that field") {
                val snapshot = fixture("lane/lane-capabilities")
                val lane = snapshot.get("products").get(0).get("lane") as ObjectNode
                lane.put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane has an unknown field `colour`. The layout allows: working, blocked, spendTodayUsd, asOf, domains, unassigned."
            }

            it("refuses a lane agent field the layout does not name and names that field") {
                val snapshot = fixture("lane/lane-capabilities")
                val agent =
                    snapshot
                        .get("products")
                        .get(0)
                        .get("lane")
                        .get("domains")
                        .get(0)
                        .get("capabilities")
                        .get(0)
                        .get("agents")
                        .get(0) as ObjectNode
                agent.put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.domains[0].capabilities[0].agents[0] has an unknown field `colour`. The layout allows: name, state."
            }

            it("refuses an agent state that is not a word of the layout and names the value") {
                val snapshot = fixture("lane/lane-capabilities")
                val agent =
                    snapshot
                        .get("products")
                        .get(0)
                        .get("lane")
                        .get("domains")
                        .get(0)
                        .get("capabilities")
                        .get(0)
                        .get("agents")
                        .get(0) as ObjectNode
                agent.put("state", "idle")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.domains[0].capabilities[0].agents[0].state is \"idle\". Use one of: working, waiting, blocked, silent, done, failed."
            }

            it("refuses an agent state under the unassigned part of a lane and names the value") {
                val snapshot = fixture("lane/lane-capabilities")
                val agent =
                    snapshot
                        .get("products")
                        .get(0)
                        .get("lane")
                        .get("unassigned")
                        .get("agents")
                        .get(0) as ObjectNode
                agent.put("state", "idle")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.unassigned.agents[0].state is \"idle\". Use one of: working, waiting, blocked, silent, done, failed."
            }

            it("refuses an unknown field on the unassigned part of a lane and names that field") {
                val snapshot = fixture("lane/lane-capabilities")
                val unassigned =
                    snapshot.get("products").get(0).get("lane").get("unassigned") as ObjectNode
                unassigned.put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.unassigned has an unknown field `colour`. The layout allows: spendTodayUsd, agents."
            }

            it("refuses an unknown field on a lane domain and names that field") {
                val snapshot = fixture("lane/lane-capabilities")
                val domain =
                    snapshot
                        .get("products")
                        .get(0)
                        .get("lane")
                        .get("domains")
                        .get(0) as ObjectNode
                domain.put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.domains[0] has an unknown field `colour`. The layout allows: domain, spendTodayUsd, capabilities."
            }

            it("refuses an unknown field on a capability and names that field") {
                val snapshot = fixture("lane/lane-capabilities")
                val capability =
                    snapshot
                        .get("products")
                        .get(0)
                        .get("lane")
                        .get("domains")
                        .get(0)
                        .get("capabilities")
                        .get(0) as ObjectNode
                capability.put("colour", "red")

                val errors = SchemaCheck.check(snapshot)

                errors.single() shouldBe
                    "snapshot.products[0].lane.domains[0].capabilities[0] has an unknown field `colour`. The layout allows: id, spendTodayUsd, agents."
            }

            it(
                "accepts a snapshot with a lanes section of two lanes, and one with an empty section"
            ) {
                SchemaCheck.check(fixture("snapshot-with-lanes")).shouldBeEmpty()
                SchemaCheck.check(
                        fixture("all-well").also {
                            it.set("lanes", ObjectMapper().createArrayNode())
                        }
                    )
                    .shouldBeEmpty()
            }

            it("refuses a lane with a field the layout does not name, and names that field") {
                val snapshot = fixture("snapshot-with-lanes")
                (snapshot.get("lanes").get(0) as ObjectNode).put("colour", "red")

                SchemaCheck.check(snapshot).single() shouldContain
                    "snapshot.lanes[0] has an unknown field `colour`."
            }

            it("refuses a lane that lacks asOf or silent, and names that field") {
                for (field in listOf("asOf", "silent")) {
                    val snapshot = fixture("snapshot-with-lanes")
                    (snapshot.get("lanes").get(1) as ObjectNode).remove(field)

                    SchemaCheck.check(snapshot).single() shouldBe
                        "snapshot.lanes[1] is missing the required field `$field`."
                }
            }

            it("refuses an unknown field in each list of a lane, and names its path") {
                for (list in listOf("blockers", "asks", "pulls", "writers", "bench")) {
                    val snapshot = fixture("snapshot-with-lanes")
                    (snapshot.get("lanes").get(0).get(list).get(0) as ObjectNode).put("colour", "x")

                    SchemaCheck.check(snapshot).single() shouldContain
                        "snapshot.lanes[0].$list[0] has an unknown field `colour`."
                }
            }

            it(
                "refuses a pull check, a writer runtime, state and outcome that are not words of the layout"
            ) {
                val lane = { fixture("snapshot-with-lanes").let { it to it.get("lanes").get(0) } }
                for ((path, field, list) in
                    listOf(
                        Triple("pulls", "checks", "passing, failing, running, none"),
                        Triple("writers", "runtime", "host, sandbox"),
                        Triple("writers", "state", "working, done, failed, stopped"),
                        Triple("writers", "outcome", "none, merged, sent-back, failed"),
                    )) {
                    val (snapshot, first) = lane()
                    (first.get(path).get(0) as ObjectNode).put(field, "green")

                    SchemaCheck.check(snapshot).single() shouldBe
                        "snapshot.lanes[0].$path[0].$field is \"green\". Use one of: $list."
                }
            }

            it("accepts a lanesLeftOut of 1 or more, and refuses any other value") {
                val withCount = { value: String ->
                    fixture("snapshot-with-lanes").also {
                        it.set("lanesLeftOut", ObjectMapper().readTree(value))
                    }
                }

                SchemaCheck.check(withCount("1")).shouldBeEmpty()
                for (value in listOf("0", "-1", "1.5", "\"3\"", "null")) {
                    SchemaCheck.check(withCount(value)).single() shouldBe
                        "snapshot.lanesLeftOut is $value. It must be a whole number of 1 or more."
                }
            }

            it("refuses a lanes section that is not a list") {
                val snapshot =
                    fixture("all-well").also { it.set("lanes", ObjectMapper().createObjectNode()) }

                SchemaCheck.check(snapshot).single() shouldContain "lanes"
            }

            it("accepts a snapshot with a factory block") {
                SchemaCheck.check(fixture("snapshot-with-factory")).shouldBeEmpty()
            }

            it("refuses a factory block that lacks asOf or stale, and names that field") {
                for (field in listOf("asOf", "stale")) {
                    val snapshot = fixture("snapshot-with-factory")
                    (snapshot.get("factory") as ObjectNode).remove(field)

                    SchemaCheck.check(snapshot).single() shouldBe
                        "snapshot.factory is missing the required field `$field`."
                }
            }

            it(
                "accepts the completion times in the main of a factory block, and names a field that is not one of them"
            ) {
                val snapshot = fixture("snapshot-with-factory")
                val main = snapshot.at("/factory/main") as ObjectNode
                main.put("fullRunCompletedAt", "2026-12-18T09:40:00Z")
                main.putNull("pushRunCompletedAt")

                SchemaCheck.check(snapshot).shouldBeEmpty()

                main.put("completedAt", "2026-12-18T09:40:00Z")
                SchemaCheck.check(snapshot).single() shouldContain "unknown field `completedAt`"
            }

            it("refuses an unknown field in each object of a factory block, and names its path") {
                for ((pointer, path) in
                    listOf(
                        "" to "",
                        "/main" to ".main",
                        "/envs" to ".envs",
                        "/owner/0" to ".owner[0]",
                        "/totals" to ".totals",
                        "/totals/ticketsByTier/0" to ".totals.ticketsByTier[0]",
                        "/totals/terminals/0" to ".totals.terminals[0]",
                    )) {
                    val snapshot = fixture("snapshot-with-factory")
                    (snapshot.at("/factory$pointer") as ObjectNode).put("colour", "x")

                    SchemaCheck.check(snapshot).single() shouldContain
                        "snapshot.factory$path has an unknown field `colour`."
                }
            }

            it("refuses a main state and an environment state that are not words of the layout") {
                for ((section, field, list) in
                    listOf(
                        Triple("main", "state", "green, red, unknown"),
                        Triple("envs", "nonprod", "up, down, unknown"),
                        Triple("envs", "prod", "up, down, unknown"),
                    )) {
                    val snapshot = fixture("snapshot-with-factory")
                    (snapshot.at("/factory/$section") as ObjectNode).put(field, "amber")

                    SchemaCheck.check(snapshot).single() shouldBe
                        "snapshot.factory.$section.$field is \"amber\". Use one of: $list."
                }
            }

            it("refuses a stale that is not a boolean") {
                val snapshot = fixture("snapshot-with-factory")
                (snapshot.get("factory") as ObjectNode).put("stale", "no")

                SchemaCheck.check(snapshot).single() shouldBe
                    "snapshot.factory.stale is \"no\". It must be true or false."
            }

            it("refuses a mandate count that is a word other than unknown, with FIELD_INVALID") {
                val section = mandateSection()
                (section.get(0).get("tickets") as ObjectNode).put("closed", "twelve")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].tickets.closed must be a whole number " +
                        "of 0 or more, or the word `unknown`."
            }

            it("refuses a negative open pull count, with FIELD_INVALID and the field") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("openPulls", -1)

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].openPulls must be a whole number " +
                        "of 0 or more, or the word `unknown`."
            }

            it("names the field and never the posted value in a mandate message") {
                val section = mandateSection()
                (section.get(0).get("tickets") as ObjectNode).put("closed", "twelve")

                SchemaCheck.check(withMandates(section)).single() shouldNotContain "twelve"
            }

            it("keeps only the FIELD_INVALID messages for the 422 body") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("openPulls", -1)
                val snapshot = withMandates(section)
                snapshot.put("product", "UPPER")

                val errors = SchemaCheck.check(snapshot)

                fieldMessages(errors).single() shouldContain "openPulls"
            }

            it(
                "accepts a wrong mandate count when mandate values are off, and refuses a new field"
            ) {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("openPulls", -1)
                val snapshot = withMandates(section)

                SchemaCheck.check(snapshot, mandateValues = false).shouldBeEmpty()

                (section.get(0) as ObjectNode).put("colour", "red")
                SchemaCheck.check(snapshot, mandateValues = false).single() shouldContain
                    "snapshot.mandates[0] has an unknown field whose name is not shown"
            }

            it("refuses a tickets object missing a count when mandate values are off") {
                val section = mandateSection()
                (section.get(0).get("tickets") as ObjectNode).remove("total")

                SchemaCheck.check(withMandates(section), mandateValues = false).single() shouldBe
                    "snapshot.mandates[0].tickets is missing the required field `total`."
            }

            it("accepts a mandate count of the word unknown") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("openPulls", "unknown")

                SchemaCheck.check(withMandates(section)).shouldBeEmpty()
            }

            it("refuses an oldest open pull age that is neither a whole number, none nor unknown") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("oldestOpenPullHours", "soon")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].oldestOpenPullHours must be a whole " +
                        "number of hours of 0 or more, or the word `none` or `unknown`."
            }

            it("refuses a last merge time that is not a UTC time, none or unknown") {
                val section = mandateSection()
                (section.get(0) as ObjectNode).put("lastMergedAt", "yesterday")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].lastMergedAt must be a UTC time " +
                        "that ends in Z, or the word `none` or `unknown`."
            }

            it("refuses a release commit that is not 40 lower-case hex characters or unknown") {
                val section = mandateSection()
                ((section.get(0).get("release")) as ObjectNode).put("mainHead", "abc")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].release.mainHead must be a commit of 40 " +
                        "lower-case hexadecimal characters, or the word `unknown`."
            }

            it("refuses an empty name and a name of 81 characters, with FIELD_INVALID") {
                val empty = mandateSection()
                (empty.get(0) as ObjectNode).put("name", "")
                val long = mandateSection()
                (long.get(0) as ObjectNode).put("name", "x".repeat(81))

                val expected =
                    "FIELD_INVALID: snapshot.mandates[0].name must be text of 1 to 80 characters."
                SchemaCheck.check(withMandates(empty)).single() shouldBe expected
                SchemaCheck.check(withMandates(long)).single() shouldBe expected
            }

            it("refuses a release behind that is neither true, false nor unknown") {
                val section = mandateSection()
                ((section.get(0).get("release")) as ObjectNode).put("behind", "yes")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].release.behind must be true, false or " +
                        "the word `unknown`."
            }

            it("refuses an unknown field inside tickets, with FIELD_INVALID and no name shown") {
                val section = mandateSection()
                (section.get(0).get("tickets") as ObjectNode).put("colour", "red")

                SchemaCheck.check(withMandates(section)).single() shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].tickets has an unknown field whose name " +
                        "is not shown. The layout allows: closed, total."
            }
        }
    })

private const val MANDATE_SECTION =
    """[{"name":"Undercurrent","label":"tier:now-1","tickets":{"closed":12,"total":20},""" +
        """"openPulls":2,"oldestOpenPullHours":30,"lastMergedAt":"2026-12-16T08:10:00Z",""" +
        """"release":{"nonprodCommit":"1111111111111111111111111111111111111111",""" +
        """"mainHead":"2222222222222222222222222222222222222222","behind":true}}]"""

private fun mandateSection(): JsonNode = ObjectMapper().readTree(MANDATE_SECTION)

private fun withMandates(section: JsonNode): ObjectNode =
    fixture("all-well").also { it.set("mandates", section) }
