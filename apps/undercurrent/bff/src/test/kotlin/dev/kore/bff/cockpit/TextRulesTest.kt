package dev.kore.bff.cockpit

import io.kotest.assertions.withClue
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import java.io.File
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val kinds = listOf("lane", "factory", "snapshot", "lane-subject")

private val examples = JsonMapper.builder().build().readTree(File("../schema/text-examples.json"))

private fun textOf(example: JsonNode): String {
    val text = StringBuilder()
    for (part in example.get("parts")) {
        text.append(part.stringValue())
    }
    return text.toString()
}

private fun kindsOf(example: JsonNode): List<String> =
    example.get("record")?.let { listOf(it.stringValue()) } ?: kinds

class TextRulesTest :
    DescribeSpec({
        describe("the one rule list on the one example set") {
            it("refuses each refused example under its rule") {
                for (example in examples.get("refused")) {
                    for (kind in kindsOf(example)) {
                        val text = textOf(example)
                        val rule = example.get("rule").stringValue()

                        withClue("$kind: $text") {
                            TextRules.brokenRulesOf(text, kind) shouldContain rule
                        }
                    }
                }
            }

            it("takes each allowed example") {
                for (example in examples.get("allowed")) {
                    for (kind in kindsOf(example)) {
                        val text = textOf(example)

                        withClue("$kind: $text") {
                            TextRules.brokenRulesOf(text, kind).shouldBeEmpty()
                        }
                    }
                }
            }

            it("takes each allowed slug and refuses each refused one") {
                for (slug in examples.get("allowedSlugs")) {
                    withClue(slug.stringValue()) {
                        TextRules.isSlug(slug.stringValue()) shouldBe true
                    }
                }
                for (slug in examples.get("refusedSlugs")) {
                    withClue(slug.stringValue()) {
                        TextRules.isSlug(slug.stringValue()) shouldBe false
                    }
                }
            }
        }
    })
