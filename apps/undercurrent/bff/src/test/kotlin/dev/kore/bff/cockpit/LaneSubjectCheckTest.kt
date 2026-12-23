package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private val mapper = ObjectMapper()

private fun subject(name: String): ObjectNode =
    mapper.readTree(File("../schema/fixtures/lane-subject/$name.json")) as ObjectNode

private fun ObjectNode.firstRequest(): ObjectNode = get("requests").get(0) as ObjectNode

private fun undercurrent(): ObjectNode = subject("subject-undercurrent")

class LaneSubjectCheckTest :
    DescribeSpec({
        describe("LaneSubjectCheck.check") {
            it("accepts the undercurrent subject fixture") {
                LaneSubjectCheck.check(undercurrent()).shouldBeEmpty()
            }

            it("refuses an unknown field and gives its pointer and the rule") {
                LaneSubjectCheck.check(subject("refused-subject-unknown-field"))
                    .shouldContainExactly(SubjectRefusal("/requests/0/colour", "unknown-field"))
            }

            it("refuses a path in a title with the rule redaction, and never the path") {
                val refused = LaneSubjectCheck.check(subject("refused-subject-path-in-title"))

                refused.shouldContainExactly(SubjectRefusal("/requests/0/title", "redaction"))
                refused.toString() shouldNotContain "/home/"
            }

            it("refuses a title of 121 characters with the rule maxLength") {
                LaneSubjectCheck.check(subject("refused-subject-long-title"))
                    .shouldContainExactly(SubjectRefusal("/requests/0/title", "maxLength"))
            }

            it(
                "refuses a token-shaped title, built at run time so that no token is written in the test"
            ) {
                val token = listOf("gh", "p_", "A1b2C3d4E5f6G7h8").joinToString("")
                val body = undercurrent()
                body.firstRequest().put("title", "Ship $token")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0/title", "redaction"))
            }

            it("refuses an email address in a title with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("title", "Write to someone@example")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0/title", "redaction"))
            }

            it("refuses a tailnet address in a key with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("key", "100.64.1.2")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0/key", "redaction"))
            }

            it("refuses a sign outside ok, late, old and ? with the rule enum") {
                val body = undercurrent()
                body.firstRequest().put("sign", "fine")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0/sign", "enum"))
            }

            it("refuses a spend that is null while its currency is set, and names the spend") {
                val body = undercurrent()
                body.firstRequest().putNull("spendCents")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(
                        SubjectRefusal("/requests/0/spendCents", "spend-null-together")
                    )
            }

            it("refuses a body without the stations object, with the rule required") {
                val body = undercurrent()
                body.remove("stations")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/stations", "required"))
            }

            it("refuses a body over 16 KiB with one refusal for the whole body") {
                val body = undercurrent()
                body.put("padding", "x".repeat(16385))

                LaneSubjectCheck.check(body).shouldContainExactly(SubjectRefusal("", "maxBytes"))
            }

            it("accepts a title of exactly 120 characters") {
                val body = undercurrent()
                body.firstRequest().put("title", "Show ".repeat(24))

                LaneSubjectCheck.check(body).shouldBeEmpty()
            }

            it("refuses an unknown field whose name holds a token, and gives the parent pointer, never the name") {
                val token = listOf("gh", "p_", "A1b2C3d4E5f6G7h8").joinToString("")
                val body = undercurrent()
                body.firstRequest().put(token, "x")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0", "unknown-field"))
            }

            it("refuses an owner name in a title with the rule redaction, taking the name from the factory redaction list") {
                val body = undercurrent()
                body.firstRequest().put("title", "Ship for $ownerName")

                LaneSubjectCheck.check(body)
                    .shouldContainExactly(SubjectRefusal("/requests/0/title", "redaction"))
            }

            it("gives the title of 121 characters the fix that names its limit") {
                LaneSubjectCheck.check(subject("refused-subject-long-title")).single().fix shouldBe
                    "Shorten the title to 120 characters or fewer."
            }

            it("gives the unknown field the fix that says a hidden name is not shown") {
                LaneSubjectCheck.check(subject("refused-subject-unknown-field")).single().fix shouldBe
                    "Remove each field that the layout does not name. A name that holds a path, a token, " +
                        "an email or an owner name is not shown: check each field of this object."
            }

            it("gives an observedAt of 81 characters the fix that names its limit") {
                val body = undercurrent()
                body.put("observedAt", "x".repeat(81))

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/observedAt", "maxLength"))
                refused.single().fix shouldBe
                    "Send a UTC time of at most 80 characters, ending in Z, such as 2026-12-23T08:00:00Z."
            }

            it("refuses a title that is a number with the rule type, and gives the fix that names a JSON string") {
                val body = undercurrent()
                body.firstRequest().put("title", 5)

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/title", "type"))
                refused.single().fix shouldBe "Send the value as a JSON string."
            }

            it("refuses a currency that is a number with the rule type, and gives the fix that names its shape") {
                val body = undercurrent()
                body.firstRequest().put("currency", 5)

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/currency", "type"))
                refused.single().fix shouldBe "Send a JSON string of three capital letters, or null."
            }

            it("refuses requests that is not an array with the rule type, and gives the fix that names the array") {
                val body = undercurrent()
                body.put("requests", "none")

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests", "type"))
                refused.single().fix shouldBe "Send requests as a JSON array of request objects."
            }

            it("accepts a link and a key whose names are long and hyphenated") {
                val body = undercurrent()
                body.firstRequest()
                    .put("link", "https://github.com/corekraft/undercurrent-lane-subjects-long-name/issues/1")
                body.firstRequest().put("key", "lane-subject-key-with-many-hyphens-0123456789")

                LaneSubjectCheck.check(body).shouldBeEmpty()
            }

            it("refuses a key with a run of 32 letters and digits with the rule redaction, and never the key") {
                val run = "abcdefghijklmnopqrstuvwxyz012345"
                val body = undercurrent()
                body.firstRequest().put("key", run)

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/key", "redaction"))
                refused.toString() shouldNotContain run
            }

            it("refuses a currency of two letters with the rule pattern, and gives the fix that names its shape") {
                val body = undercurrent()
                body.firstRequest().put("currency", "US")

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/currency", "pattern"))
                refused.single().fix shouldBe "Send three capital letters, such as USD, or null."
            }

            it("refuses a currency of four letters with the rule pattern, and never the currency") {
                val body = undercurrent()
                body.firstRequest().put("currency", "USDX")

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/currency", "pattern"))
                refused.toString() shouldNotContain "USDX"
            }

            it("refuses a product of 41 characters with the rule pattern, and gives the fix that names its shape") {
                val body = undercurrent()
                body.put("product", "a".repeat(41))

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/product", "pattern"))
                refused.single().fix shouldBe
                    "Send a product of 1 to 40 characters: lower-case letters, digits and hyphens, " +
                        "such as undercurrent."
            }

            it("refuses a link whose repository holds a token shape with the rule redaction, and never the link") {
                val token = listOf("gh", "p_", "A1b2C3d4E5f6G7h8").joinToString("")
                val body = undercurrent()
                body.firstRequest().put("link", "https://github.com/corekraft/$token/issues/1")

                val refused = LaneSubjectCheck.check(body)

                refused.shouldContainExactly(SubjectRefusal("/requests/0/link", "redaction"))
                refused.toString() shouldNotContain token
            }
        }
    })

private val ownerName: String = ownerNames.first()
