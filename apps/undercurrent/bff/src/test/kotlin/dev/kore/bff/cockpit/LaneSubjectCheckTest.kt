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

private const val LIST_HINT =
    "The allowed repositories are in apps/undercurrent/schema/text-rules.json; " +
        "add a public repository there with a pull request."
private const val REDACTION_FIX =
    "Remove the path, the token, the email, the owner name, the network address " +
        "or a run of 32 or more letters, digits, +, _ or = with no break. " +
        "Reword a word that starts with / or a web address that is not an allowed link. " +
        LIST_HINT
private const val LINK_FIX =
    "Send a link to an issue or a pull request of an allowed repository, such as " +
        "https://github.com/corekraft/kore/issues/1. " +
        LIST_HINT
private const val HIDDEN_FIX =
    "Remove each field that the layout does not name. Its name is not shown: " +
        "check each field of this object."
private const val OBSERVED_AT_FIX =
    "Send a UTC time of at most 80 characters, ending in Z, such as 2026-12-23T08:00:00Z."
private const val PRODUCT_FIX =
    "Send a product of 1 to 40 characters: lower-case letters, digits and hyphens, " +
        "with no run of 20 or more hex characters, such as undercurrent."
private const val CURRENCY_TYPE_FIX = "Send a JSON string of three capital letters, or null."
private const val TITLE_TYPE_FIX = "Send the value as a JSON string."
private const val CURRENCY_SHAPE_FIX = "Send three capital letters, such as USD, or null."
private const val REQUESTS_TYPE_FIX = "Send requests as a JSON array of request objects."
private val token: String = listOf("gh", "p_", "A1b2C3d4E5f6G7h8").joinToString("")

private fun subject(name: String): ObjectNode =
    mapper.readTree(File("../schema/fixtures/lane-subject/$name.json")) as ObjectNode

private fun ObjectNode.firstRequest(): ObjectNode = get("requests").get(0) as ObjectNode

private fun undercurrent(): ObjectNode = subject("subject-undercurrent")

private fun refusals(body: ObjectNode): List<SubjectRefusal> = LaneSubjectCheck.check(body)

class LaneSubjectCheckTest :
    DescribeSpec({
        describe("LaneSubjectCheck.check") {
            it("accepts the undercurrent subject fixture") {
                refusals(undercurrent()).shouldBeEmpty()
            }

            it("refuses an unknown field and gives its place and the rule") {
                val refused = refusals(subject("refused-subject-unknown-field"))
                val expected = SubjectRefusal("/requests/0/<unknown-field>", "unknown-field")

                refused.shouldContainExactly(expected)
            }

            it("refuses a path in a title with the rule redaction, and never the path") {
                val refused = refusals(subject("refused-subject-path-in-title"))
                val expected = SubjectRefusal("/requests/0/title", "redaction")

                refused.shouldContainExactly(expected)
                refused.toString() shouldNotContain "/home/"
            }

            it("refuses a path in a title wherever it starts") {
                textsWithAPathStart.forEach { text ->
                    val body = undercurrent()
                    body.firstRequest().put("title", text)
                    val expected = SubjectRefusal("/requests/0/title", "redaction")

                    refusals(body).shouldContainExactly(expected)
                }
            }

            it("refuses a title of 121 characters with the rule maxLength") {
                val refused = refusals(subject("refused-subject-long-title"))
                val expected = SubjectRefusal("/requests/0/title", "maxLength")

                refused.shouldContainExactly(expected)
            }

            it("refuses a token-shaped title, built at run time, with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("title", "Ship $token")
                val expected = SubjectRefusal("/requests/0/title", "redaction")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses an email address in a title with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("title", "Write to someone@example")
                val expected = SubjectRefusal("/requests/0/title", "redaction")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a tailnet address in a key with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("key", "100.64.1.2")
                val expected = SubjectRefusal("/requests/0/key", "redaction")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a sign outside ok, late, old and ? with the rule enum") {
                val body = undercurrent()
                body.firstRequest().put("sign", "fine")
                val expected = SubjectRefusal("/requests/0/sign", "enum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a spend that is null while its currency is set, and names the spend") {
                val body = undercurrent()
                body.firstRequest().putNull("spendCents")
                val expected = SubjectRefusal("/requests/0/spendCents", "spend-null-together")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a body without the stations object, with the rule required") {
                val body = undercurrent()
                body.remove("stations")
                val expected = SubjectRefusal("/stations", "required")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a body over 16 KiB with one refusal for the whole body") {
                val body = undercurrent()
                body.put("padding", "x".repeat(16385))
                val expected = SubjectRefusal("", "maxBytes")

                refusals(body).shouldContainExactly(expected)
            }

            it("accepts a title of exactly 120 characters") {
                val body = undercurrent()
                body.firstRequest().put("title", "Show ".repeat(24))

                refusals(body).shouldBeEmpty()
            }

            it("refuses a token-named unknown field by its place and never its name") {
                val body = undercurrent()
                body.firstRequest().put(token, "x")
                val expected = SubjectRefusal("/requests/0/<unknown-field>", "unknown-field")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses an owner name in a title with the rule redaction, from the factory list") {
                val body = undercurrent()
                body.firstRequest().put("title", "Ship for $ownerName")
                val expected = SubjectRefusal("/requests/0/title", "redaction")

                refusals(body).shouldContainExactly(expected)
            }

            it("gives the title of 121 characters the fix that names its limit") {
                val refused = refusals(subject("refused-subject-long-title"))

                refused.single().fix shouldBe "Shorten the title to 120 characters or fewer."
            }

            it("gives the unknown field the fix that says a hidden name is not shown") {
                val refused = refusals(subject("refused-subject-unknown-field"))

                refused.single().fix shouldBe HIDDEN_FIX
            }

            it("gives an observedAt of 81 characters the fix that names its limit") {
                val body = undercurrent()
                body.put("observedAt", "x".repeat(81))
                val refused = refusals(body)
                val expected = SubjectRefusal("/observedAt", "maxLength")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe OBSERVED_AT_FIX
            }

            it("refuses a title that is a number, with the rule type and the JSON string fix") {
                val body = undercurrent()
                body.firstRequest().put("title", 5)
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests/0/title", "type")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe TITLE_TYPE_FIX
            }

            it("refuses a currency that is a number, with the rule type and its shape fix") {
                val body = undercurrent()
                body.firstRequest().put("currency", 5)
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests/0/currency", "type")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe CURRENCY_TYPE_FIX
            }

            it("refuses requests that is not an array, with the rule type and the array fix") {
                val body = undercurrent()
                body.put("requests", "none")
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests", "type")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe REQUESTS_TYPE_FIX
            }

            it("refuses more than 50 requests with the rule maxItems, at the requests pointer") {
                val body = undercurrent()
                val requests = body.putArray("requests")
                repeat(51) { requests.add(undercurrent().firstRequest()) }
                val expected = SubjectRefusal("/requests", "maxItems")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a link to another repository and names the file of the list") {
                val body = undercurrent()
                body.firstRequest().put("link", "https://github.com/corekraft/other/issues/1")
                val refused = refusals(body)

                refused.map { it.rule }.shouldContainExactly("pattern", "redaction")
                refused.map { it.fix }.shouldContainExactly(LINK_FIX, REDACTION_FIX)
            }

            it("refuses a product that holds a run of 20 hex characters") {
                val body = undercurrent()
                body.put("product", "lane-" + "0123456789abcdef0123")
                val expected = SubjectRefusal("/product", "pattern")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a link outside the corekraft organisation as a shape and as a path") {
                val body = undercurrent()
                body.firstRequest().put("link", "https://github.com/other/kore/issues/1")

                refusals(body)
                    .shouldContainExactly(
                        SubjectRefusal("/requests/0/link", "pattern"),
                        SubjectRefusal("/requests/0/link", "redaction"),
                    )
            }

            it("refuses a negative spend with the rule minimum, at the pointer of the spend") {
                val body = undercurrent()
                body.firstRequest().put("spendCents", -1)
                val expected = SubjectRefusal("/requests/0/spendCents", "minimum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a negative station count with the rule minimum, at the station") {
                val body = undercurrent()
                (body.get("stations") as ObjectNode).put("live", -1)
                val expected = SubjectRefusal("/stations/live", "minimum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a station outside its five words with the rule enum") {
                val body = undercurrent()
                body.firstRequest().put("station", "shipped")
                val expected = SubjectRefusal("/requests/0/station", "enum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a band outside its four words with the rule enum") {
                val body = undercurrent()
                body.firstRequest().put("band", "stale")
                val expected = SubjectRefusal("/requests/0/band", "enum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a schemaVersion other than 1 with the rule enum") {
                val body = undercurrent()
                body.put("schemaVersion", 2)
                val expected = SubjectRefusal("/schemaVersion", "enum")

                refusals(body).shouldContainExactly(expected)
            }

            it("refuses a kind other than lane with the rule enum") {
                val body = undercurrent()
                body.put("kind", "team")
                val expected = SubjectRefusal("/kind", "enum")

                refusals(body).shouldContainExactly(expected)
            }

            it("accepts a long hyphenated key and a link of an allowed repository") {
                val body = undercurrent()
                body.firstRequest().put("link", "https://github.com/corekraft/kore/issues/1")
                body.firstRequest().put("key", "lane-subject-key-with-many-hyphens-0123456789")

                refusals(body).shouldBeEmpty()
            }

            it("refuses a run of 32 letters and digits in a key, with the rule redaction") {
                val run = "abcdefghijklmnopqrstuvwxyz012345"
                val body = undercurrent()
                body.firstRequest().put("key", run)
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests/0/key", "redaction")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe REDACTION_FIX
                refused.toString() shouldNotContain run
            }

            it("refuses a currency of two letters with the rule pattern and the shape fix") {
                val body = undercurrent()
                body.firstRequest().put("currency", "US")
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests/0/currency", "pattern")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe CURRENCY_SHAPE_FIX
            }

            it("refuses a currency of four letters with the rule pattern, never the currency") {
                val body = undercurrent()
                body.firstRequest().put("currency", "USDX")
                val refused = refusals(body)
                val expected = SubjectRefusal("/requests/0/currency", "pattern")

                refused.shouldContainExactly(expected)
                refused.toString() shouldNotContain "USDX"
            }

            it("refuses a product of 41 characters with the rule pattern and the shape fix") {
                val body = undercurrent()
                body.put("product", "a".repeat(41))
                val refused = refusals(body)
                val expected = SubjectRefusal("/product", "pattern")

                refused.shouldContainExactly(expected)
                refused.single().fix shouldBe PRODUCT_FIX
            }

            it("refuses a link with a token-shaped repository, with the rule redaction") {
                val body = undercurrent()
                body.firstRequest().put("link", "https://github.com/corekraft/$token/issues/1")
                val refused = refusals(body)
                refused.shouldContainExactly(
                    SubjectRefusal("/requests/0/link", "pattern"),
                    SubjectRefusal("/requests/0/link", "redaction"),
                )
                refused.toString() shouldNotContain token
            }
        }
    })

private val ownerName: String = ownerNames.first()
