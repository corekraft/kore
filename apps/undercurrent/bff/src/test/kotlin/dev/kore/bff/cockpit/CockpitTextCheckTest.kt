package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import tools.jackson.databind.json.JsonMapper

internal val textsWithAPathStart =
    listOf("read [/invented]", "read </invented>", "read first,/invented")

internal const val REWORD_ANSWER =
    "Remove each path, network address, local name, e-mail sign, token, owner name and long " +
        "run of letters and digits. Reword a word that starts with /, and use only an allowed " +
        "link of https://github.com/corekraft/kore/. A name is 1 to 40 lower-case letters, " +
        "digits and hyphens, and it holds no run of 20 or more hex characters. The rules are " +
        "in apps/undercurrent/schema/text-rules.json. Then send the record again."

private val otherTextsWithAPathStart =
    listOf(
        "/invented",
        "https://example.test/invented",
        "https://github.com/corekraft,/invented",
        "https://github.com/other/invented",
        "https://github.com/corekraft",
    )

private val plainTexts =
    listOf(
        "and/or 24/7",
        "infra/plans/invented.md",
        "https://github.com/corekraft/kore/pull/1",
        "see (https://github.com/corekraft/kore/issues/1), then stop",
    )

private val linkTextsNotAllowed =
    listOf(
        "https://github.com/corekraft/kore/blob/main/../x.md",
        "https://github.com/corekraft/kore/blob/main/%2E%2E/x.md",
        "https:github.com/corekraft/kore/issues/1",
    )

private const val HEX_RUN_NAME = "lane-0123456789abcdef0123"

private fun post(json: String) = JsonMapper.builder().build().readTree(json)

class CockpitTextCheckTest :
    DescribeSpec({
        describe("the stricter text check with its flag on") {
            val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })

            it("refuses each text that starts a path, at its pointer") {
                for (text in textsWithAPathStart + otherTextsWithAPathStart) {
                    val record = post("""{"note":"$text"}""")

                    check.refusals("snapshot", record) shouldContainExactly listOf("/note")
                }
            }

            it(
                "takes a slash after a letter or a digit, and an allowed address of corekraft/kore"
            ) {
                for (text in plainTexts) {
                    val record = post("""{"note":"$text"}""")

                    check.refusals("snapshot", record).shouldBeEmpty()
                }
            }

            it("refuses each web address that is not an allowed link, at its pointer") {
                for (text in linkTextsNotAllowed) {
                    val record = post("""{"note":"$text"}""")

                    check.refusals("snapshot", record) shouldContainExactly listOf("/note")
                }
            }

            it("refuses a key that a rule finds and gives its place, not the key") {
                val record = post("""{"uptime":{"10.20.30.40":1}}""")

                check.refusals("snapshot", record) shouldContainExactly listOf("/uptime/<key 1>")
            }

            it("takes a commit in each commit field of the layout and refuses it in a text") {
                val commit = "0123456789abcdef0123456789abcdef01234567"
                val release = """{"nonprodCommit":"$commit","mainHead":"$commit"}"""
                val record = post("""{"release":$release,"note":"$commit"}""")

                check.refusals("snapshot", record) shouldContainExactly listOf("/note")
            }

            it("refuses a name with a long run of hex characters") {
                val record = post("""{"asks":[{"to":"$HEX_RUN_NAME"}]}""")

                check.refusals("lane agent-runtime", record) shouldContainExactly
                    listOf("/asks/0/to")
            }
        }

        describe("the stricter text check with its flag off") {
            it("takes each web address that is not an allowed link") {
                val check = CockpitTextCheck({ emptySet() }) {}

                for (text in linkTextsNotAllowed) {
                    val record = post("""{"note":"$text"}""")

                    check.refusals("snapshot", record).shouldBeEmpty()
                }
            }

            it("refuses nothing and reports the lane, each field and a count, with no text") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }
                val record =
                    post(
                        """{"now":"read /invented",
                          "pulls":[{"title":"at /hidden"},{"title":"/more"}]}"""
                    )

                check.refusals("lane agent-runtime", record).shouldBeEmpty()

                val lead = "Stricter text check, report only: lane agent-runtime, field"
                lines shouldContainExactly
                    listOf(
                        "$lead now, rule path-start, count 1.",
                        "$lead pulls, rule path-start, count 2.",
                    )
            }

            it("leaves a lane name that a rule refuses out of the report") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }
                val record = post("""{"now":"read /invented"}""")

                check.refusals("lane $HEX_RUN_NAME", record).shouldBeEmpty()

                lines shouldContainExactly
                    listOf(
                        "Stricter text check, report only: lane, field now, " +
                            "rule path-start, count 1."
                    )
            }

            it("names the top-level field only, and never a key below it") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }
                val record = post("""{"services":[{"name":{"chosen-by-poster":"/invented"}}]}""")

                check.refusals("snapshot", record).shouldBeEmpty()

                lines shouldContainExactly
                    listOf(
                        "Stricter text check, report only: snapshot, field services, " +
                            "rule path-start, count 1."
                    )
            }

            it("reports nothing when each text passes") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }

                check.refusals("snapshot", post("""{"note":"and/or"}""")).shouldBeEmpty()

                lines.shouldBeEmpty()
            }
        }
    })
