package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()

private const val VALID_REPORT =
    """{"schemaVersion":1,"kind":"sandbox","observedAt":"2026-12-28T09:00:00Z",""" +
        """"product":"undercurrent","lane":"sandbox-rows","sandbox":"sandbox-rows-1",""" +
        """"state":"working","workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}}"""

private fun refusalsOf(json: String): List<Pair<String, String>> =
    SandboxReportCheck.check(MAPPER.readTree(json)).map { it.pointer to it.rule }

class SandboxReportCheckTest :
    DescribeSpec({
        describe("the sandbox report layout") {
            it("accepts a report with every field that the layout names") {
                refusalsOf(VALID_REPORT).shouldBeEmpty()
            }

            it("refuses a state that the layout does not list, and names the field") {
                refusalsOf(
                    VALID_REPORT.replace(""""state":"working"""", """"state":"sleeping"""")
                ) shouldContainExactly listOf("/state" to "enum")
            }

            it("refuses a field that the layout does not name, and shows no name") {
                refusalsOf(
                    VALID_REPORT.replace(""""state":""", """"colour":"red","state":""")
                ) shouldContainExactly listOf("/<unknown-field>" to "unknown-field")
            }

            it("refuses a work item link to a repository that is not allowed") {
                refusalsOf(
                    VALID_REPORT.replace("corekraft/kore", "other/repo")
                ) shouldContainExactly listOf("/workItem/link" to "pattern")
            }

            it("refuses a sandbox name that holds a run of 20 hex characters") {
                refusalsOf(
                    VALID_REPORT.replace("sandbox-rows-1", "0123456789abcdef0123")
                ) shouldContainExactly listOf("/sandbox" to "pattern")
            }

            it("refuses an owner name in the lane, as a lane subject refuses it") {
                val owned =
                    VALID_REPORT.replace(""""lane":"sandbox-rows"""", """"lane":"junners"""")
                refusalsOf(owned) shouldContainExactly listOf("/lane" to "redaction")
            }

            it("refuses a report with no work item") {
                refusalsOf(
                    VALID_REPORT.replace(
                        ""","workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}""",
                        "",
                    )
                ) shouldContainExactly listOf("/workItem" to "required")
            }
        }
    })
