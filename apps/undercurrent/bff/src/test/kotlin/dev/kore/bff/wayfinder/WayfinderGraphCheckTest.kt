package dev.kore.bff.wayfinder

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import tools.jackson.databind.json.JsonMapper

private const val VALID =
    """{"schemaVersion":1,"version":5,"needsYou":[],"lanes":[{"name":"lanes-wayfinder",""" +
        """"goal":"Show the lane graph","progress":{"done":1,"total":3},""" +
        """"workNow":[{"title":"Store the graph","link":"https://github.com/corekraft/kore/issues/10063"}],""" +
        """"nextSlice":{"title":"Read the graph","link":"https://github.com/corekraft/kore/issues/10064",""" +
        """"reason":"It unblocks the screen"},"laterSlices":[]}]}"""

private fun check(text: String): List<GraphRefusal> =
    WayfinderGraphCheck.check(JsonMapper.builder().build().readTree(text))

class WayfinderGraphCheckTest :
    DescribeSpec({
        describe("the check of the lane graph") {
            it("accepts a graph with one lane and its next slice") {
                check(VALID).shouldBeEmpty()
            }

            it("names the pointer of a field that the layout does not list") {
                val refusals =
                    check(VALID.replaceFirst("\"version\":5", "\"version\":5,\"colour\":1"))

                refusals.map { it.pointer to it.rule } shouldContain
                    ("\$.colour" to "unknown-field")
            }

            it("refuses a schema version other than 1 and names the field") {
                check(VALID.replace("\"schemaVersion\":1", "\"schemaVersion\":2")).map {
                    it.pointer
                } shouldBe listOf("\$.schemaVersion")
            }

            it("refuses a lane name that is not a slug and names its pointer") {
                check(VALID.replace("lanes-wayfinder", "Lanes Wayfinder")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].name" to "not-slug")
            }

            it("refuses a link that is not an issue of the repository") {
                check(VALID.replace("corekraft/kore/issues/10064", "other/repo/issues/10064")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].nextSlice.link" to "not-link")
            }

            it("refuses a title that holds a token and names its pointer without the token") {
                val refusals = check(VALID.replace("Store the graph", "sk-abcdefgh1234"))

                refusals.map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].workNow[0].title" to "text-rule")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a reason that holds a home path and names its pointer") {
                check(VALID.replace("It unblocks the screen", "/home/agent/notes")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].nextSlice.reason" to "text-rule")
            }

            it("refuses a version beyond the whole numbers of the long range without throwing") {
                check(VALID.replace("\"version\":5", "\"version\":99999999999999999999999")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.version" to "not-whole-number")
            }

            it("refuses an unknown field whose name holds a token without repeating the token") {
                val refusals =
                    check(
                        VALID.replaceFirst("\"version\":5", "\"version\":5,\"sk-abcdefgh1234\":1")
                    )

                refusals.map { it.rule } shouldBe listOf("unknown-field")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a lane name with a run of 20 hex characters and its fix names that rule") {
                val refusals = check(VALID.replace("lanes-wayfinder", "0123456789abcdef0123"))

                refusals.map { it.rule } shouldBe listOf("not-slug")
                refusals.single().fix shouldContain "20 or more hex characters"
            }

            it("refuses a lane name that holds a token and does not repeat the name") {
                val refusals = check(VALID.replace("lanes-wayfinder", "sk-abcdefgh1234"))

                refusals.map { it.pointer to it.rule } shouldBe
                    listOf("\$.lanes[0].name" to "text-rule")
                refusals.joinToString { it.pointer + it.fix } shouldNotContain "sk-abcdefgh1234"
            }

            it("refuses a lane name that holds an owner name and names its pointer") {
                check(VALID.replace("lanes-wayfinder", "junjose")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].name" to "text-rule")
            }

            it("refuses progress whose done is above its total and names done") {
                check(VALID.replace("\"done\":1,\"total\":3", "\"done\":5,\"total\":3")).map {
                    it.pointer to it.rule
                } shouldBe listOf("\$.lanes[0].progress.done" to "done-above-total")
            }

            it("accepts progress whose done equals its total") {
                check(VALID.replace("\"done\":1,\"total\":3", "\"done\":3,\"total\":3"))
                    .shouldBeEmpty()
            }

            it(
                "names the upper limit of a whole number in the fix of a number beyond the long range"
            ) {
                val refusals =
                    check(VALID.replace("\"version\":5", "\"version\":99999999999999999999999"))

                refusals.single().fix shouldBe "Send a whole number from 0 to 9223372036854775807."
            }

            it(
                "refuses a schema version beyond the whole numbers of the long range without throwing"
            ) {
                check(
                        VALID.replace(
                            "\"schemaVersion\":1",
                            "\"schemaVersion\":99999999999999999999999",
                        )
                    )
                    .map {
                        it.pointer to it.rule
                    } shouldBe listOf("\$.schemaVersion" to "schema-version")
            }
        }
    })
