package dev.kore.bff.wayfinder

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

private val EXAMPLE = File("../schema/wayfinder-graph.example.json").readText()
private val MAPPER = JsonMapper.builder().build()

private fun check(text: String): List<GraphRefusal> =
    WayfinderGraphCheck.check(MAPPER.readTree(text))

private fun edited(mutate: (ObjectNode) -> Unit): List<GraphRefusal> {
    val graph = MAPPER.readTree(EXAMPLE) as ObjectNode
    mutate(graph)
    return WayfinderGraphCheck.check(graph)
}

private fun ObjectNode.firstLane(): ObjectNode = (get("lanes") as ArrayNode).get(0) as ObjectNode

private fun withSchemaVersion(version: String): List<GraphRefusal> = edited {
    it.replace("schemaVersion", MAPPER.readTree(version))
}

private fun changed(
    from: String,
    to: String,
): List<GraphRefusal> {
    EXAMPLE shouldContain from
    return check(EXAMPLE.replace(from, to))
}

class WayfinderGraphCheckTest :
    DescribeSpec({
        describe("the check of the lane graph") {
            it("accepts the example graph that the schema ships") {
                check(EXAMPLE).shouldBeEmpty()
            }

            it("names the pointer of a field that the layout does not list") {
                changed(""""version": 2,""", """"version": 2, "colour": 1,""").map {
                    it.pointer to it.rule
                } shouldContain ("\$.colour" to "unknown-field")
            }

            it("refuses a schema version other than 1 and names the field") {
                withSchemaVersion("2").map { it.pointer } shouldBe listOf("\$.schemaVersion")
            }

            it("refuses a lane name that is not a slug and names its pointer") {
                changed(""""name": "wayfinder"""", """"name": "Lanes Wayfinder"""").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].name" to "not-slug")
            }

            it("refuses a link that is not an issue of the repository") {
                changed("corekraft/kore/issues/10043", "other/repo/issues/10043").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].nextSlice.link" to "not-link")
            }

            it("refuses a title that holds a token and names its pointer without the token") {
                val refusals =
                    changed(
                        """"title": "Define the message of the lane graph"""",
                        """"title": "sk-abcdefgh1234"""",
                    )

                refusals.map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].workNow[0].title" to "text-rule")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a reason that holds a home path and names its pointer") {
                changed(
                        """"reason": "It has no open blocker, and the packet and the turn need it."""",
                        """"reason": "/home/agent/notes"""",
                    )
                    .map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].nextSlice.reason" to "text-rule")
            }

            it("refuses a version beyond the whole numbers of the long range without throwing") {
                changed(""""version": 2,""", """"version": 99999999999999999999999,""").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.version" to "not-whole-number")
            }

            it("refuses an unknown field whose name holds a token without repeating the token") {
                val refusals =
                    changed(""""version": 2,""", """"version": 2, "sk-abcdefgh1234": 1,""")

                refusals.map { it.rule } shouldBe listOf("unknown-field")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a lane name with a run of 20 hex characters and its fix names that rule") {
                val refusals =
                    changed(""""name": "wayfinder"""", """"name": "0123456789abcdef0123"""")

                refusals.map { it.rule } shouldBe listOf("not-slug")
                refusals.single().fix shouldContain "20 or more hex characters"
            }

            it("refuses a lane name that holds a token and does not repeat the name") {
                val refusals = changed(""""name": "wayfinder"""", """"name": "sk-abcdefgh1234"""")

                refusals.map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].name" to "text-rule")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a lane name that holds an owner name and names its pointer") {
                changed(""""name": "wayfinder"""", """"name": "junjose"""").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].name" to "text-rule")
            }

            it("refuses progress whose done is above its total and names done") {
                changed(""""done": 2, "total": 94""", """"done": 95, "total": 94""").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].progress.done" to "done-above-total")
            }

            it("accepts progress whose done equals its total") {
                changed(""""done": 2, "total": 94""", """"done": 94, "total": 94""").shouldBeEmpty()
            }

            it(
                "names the upper limit of a whole number in the fix of a number beyond the long range"
            ) {
                val refusals =
                    changed(""""version": 2,""", """"version": 99999999999999999999999,""")

                refusals.single().fix shouldBe "Send a whole number from 0 to 9223372036854775807."
            }

            it(
                "refuses a schema version beyond the whole numbers of the long range without throwing"
            ) {
                withSchemaVersion("99999999999999999999999").map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.schemaVersion" to "schema-version")
            }

            it("refuses a lane that has no goal and names the missing field") {
                edited { it.firstLane().remove("goal") }.map { it.pointer to it.rule } shouldContain
                    ("\$.lanes[0].goal" to "missing-field")
            }

            it("refuses a lanes field that is not a list and names its pointer") {
                edited { it.replace("lanes", MAPPER.readTree(""""wayfinder"""")) }
                    .map {
                        it.pointer to it.rule
                    } shouldBe listOf("\$.lanes" to "not-list")
            }

            it("refuses a lane that is not an object and names its pointer") {
                edited { it.replace("lanes", MAPPER.readTree("""["wayfinder"]""")) }
                    .map {
                        it.pointer to it.rule
                    } shouldBe listOf("\$.lanes[0]" to "not-object")
            }

            it("refuses a goal longer than 120 characters and names its pointer") {
                edited { it.firstLane().put("goal", "a".repeat(121)) }
                    .map {
                        it.pointer to it.rule
                    } shouldBe listOf("\$.lanes[0].goal" to "not-text")
            }

            it("refuses a title longer than 120 characters and names its pointer") {
                changed(
                        """"title": "Define the message of the lane graph"""",
                        """"title": "${"a".repeat(121)}"""",
                    )
                    .map {
                        it.pointer to it.rule
                    } shouldBe listOf("\$.lanes[0].workNow[0].title" to "not-text")
            }

            it("refuses a reason longer than 240 characters and names its pointer") {
                changed(
                        """"reason": "It has no open blocker, and the packet and the turn need it."""",
                        """"reason": "${"a".repeat(241)}"""",
                    )
                    .map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].nextSlice.reason" to "not-text")
            }

            it("accepts a lane whose next slice is null") {
                edited { it.firstLane().putNull("nextSlice") }.shouldBeEmpty()
            }
        }
    })
