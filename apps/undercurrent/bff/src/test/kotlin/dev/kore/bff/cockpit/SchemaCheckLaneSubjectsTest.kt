package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.string.shouldContain
import java.io.File
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode

private val MAPPER = ObjectMapper()

private fun allWellWith(laneSubjects: String): ObjectNode {
    val snapshot = MAPPER.readTree(File("../schema/fixtures/all-well.json")) as ObjectNode
    snapshot.set("laneSubjects", MAPPER.readTree(laneSubjects))
    return snapshot
}

private const val ONE_SUBJECT =
    """[{"schemaVersion":1,"kind":"lane","product":"undercurrent","observedAt":"2026-12-28T09:00:00Z",""" +
        """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":3},""" +
        """"requests":[]}]"""

private const val SUBJECT_WITH_AN_UNKNOWN_FIELD =
    """[{"schemaVersion":1,"kind":"lane","product":"undercurrent","observedAt":"2026-12-28T09:00:00Z",""" +
        """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":3},""" +
        """"requests":[],"colour":"red"}]"""

class SchemaCheckLaneSubjectsTest :
    DescribeSpec({
        describe("SchemaCheck.check with laneSubjects") {
            it("accepts a snapshot whose laneSubjects holds lane subject bodies") {
                SchemaCheck.check(allWellWith(ONE_SUBJECT)).shouldBeEmpty()
            }

            it(
                "refuses an unknown field in a laneSubjects entry and names the list and the field"
            ) {
                val errors = SchemaCheck.check(allWellWith(SUBJECT_WITH_AN_UNKNOWN_FIELD))

                errors shouldHaveSize 1
                errors.single() shouldContain "laneSubjects"
                errors.single() shouldContain "colour"
            }

            it(
                "accepts a laneSubjectsLeftOut of 1 or more, and refuses zero, with the field named"
            ) {
                SchemaCheck.check(allWellWith(ONE_SUBJECT).apply { put("laneSubjectsLeftOut", 2) })
                    .shouldBeEmpty()

                val errors =
                    SchemaCheck.check(
                        allWellWith(ONE_SUBJECT).apply { put("laneSubjectsLeftOut", 0) }
                    )

                errors.single() shouldContain "laneSubjectsLeftOut"
            }
        }
    })
