package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import tools.jackson.databind.json.JsonMapper

internal val textsWithAPathStart =
    listOf("read [/invented]", "read </invented>", "read first,/invented")

internal const val REWORD_ANSWER =
    "Reword a word that starts with / or a web address outside https://github.com/corekraft/, " +
        "then send the record again."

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
        "see (https://github.com/corekraft/kore), then stop",
    )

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

            it("takes a slash after a letter or a digit, and an address of the organisation") {
                for (text in plainTexts) {
                    val record = post("""{"note":"$text"}""")

                    check.refusals("snapshot", record).shouldBeEmpty()
                }
            }
        }

        describe("the stricter text check with its flag off") {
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
                lines shouldContainExactly listOf("$lead now, count 1.", "$lead pulls, count 2.")
            }

            it("names the top-level field only, and never a key below it") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }
                val record = post("""{"services":[{"name":{"chosen-by-poster":"/invented"}}]}""")

                check.refusals("snapshot", record).shouldBeEmpty()

                lines shouldContainExactly
                    listOf("Stricter text check, report only: snapshot, field services, count 1.")
            }

            it("reports nothing when each text passes") {
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }

                check.refusals("snapshot", post("""{"note":"and/or"}""")).shouldBeEmpty()

                lines.shouldBeEmpty()
            }
        }
    })
