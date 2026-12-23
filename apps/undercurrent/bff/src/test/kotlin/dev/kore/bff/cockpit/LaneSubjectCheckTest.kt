package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.string.shouldContain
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

            it("gives each refusal a fix that names its remedy") {
                LaneSubjectCheck.check(subject("refused-subject-long-title")).single().fix shouldContain "120"
                LaneSubjectCheck.check(subject("refused-subject-unknown-field")).single().fix shouldContain "Remove"
            }
        }
    })

private val ownerName: String =
    Regex("\"([^\"]*)\"")
        .find(
            File("src/main/kotlin/dev/kore/bff/cockpit/FactoryRedaction.kt")
                .readText()
                .substringAfter("private val ownerNames = listOf("),
        )!!
        .groupValues[1]
