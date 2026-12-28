package dev.kore.bff.records

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import java.io.File
import tools.jackson.databind.ObjectMapper

private val mapper = ObjectMapper()

private val fixtureFolder = File("src/test/resources/subject-kinds")

private val closedListWires =
    listOf(
        "service",
        "agent",
        "lane",
        "feature",
        "idea",
        "plan",
        "step",
        "database",
        "backup",
        "drill",
        "product",
        "domain",
        "capability",
    )

private fun fixtureKind(wire: String): String =
    mapper.readTree(File(fixtureFolder, "$wire.json")).get("kind").asString()

class SubjectKindCheckTest :
    DescribeSpec({
        describe("SubjectKindCheck.kindOf on the fixtures of the closed list") {
            it("lists the thirteen kinds of the closed list in this order") {
                SubjectKind.entries.filter { it.onClosedList }.map { it.wire } shouldBe
                    closedListWires
            }

            it("has one fixture for each of the thirteen kinds and no other") {
                fixtureFolder
                    .listFiles { file -> file.extension == "json" }!!
                    .map { it.nameWithoutExtension }
                    .shouldContainExactlyInAnyOrder(closedListWires)
            }

            closedListWires.forEach { wire ->
                it("accepts the kind $wire from its fixture") {
                    SubjectKindCheck.kindOf(fixtureKind(wire)) shouldBe
                        SubjectKind.valueOf(wire.uppercase())
                }
            }
        }

        describe("SubjectKindCheck.kindOf on a kind outside the closed list") {
            it("refuses an unknown kind and its message names the thirteen kinds") {
                val error =
                    shouldThrow<IllegalArgumentException> { SubjectKindCheck.kindOf("colour") }

                error.message shouldBe
                    "No subject kind named `colour`. Use one of: service, agent, lane, feature, " +
                        "idea, plan, step, database, backup, drill, product, domain, capability."
            }

            it("refuses a kind that stored records use but the closed list leaves out") {
                shouldThrow<IllegalArgumentException> { SubjectKindCheck.kindOf("flag") }
                shouldThrow<IllegalArgumentException> { SubjectKindCheck.kindOf("planstep") }
            }

            it("refuses a kind whose letters differ in case") {
                shouldThrow<IllegalArgumentException> { SubjectKindCheck.kindOf("Service") }
            }
        }

        describe("SubjectKind wire values") {
            it("keeps the wire value of each kind that stored records already use") {
                mapOf(
                        SubjectKind.IDEA to "idea",
                        SubjectKind.PLAN to "plan",
                        SubjectKind.PLANSTEP to "planstep",
                        SubjectKind.FLAG to "flag",
                        SubjectKind.UPTIMEDAY to "uptimeday",
                        SubjectKind.ACTIVATION to "activation",
                        SubjectKind.MANDATES to "mandates",
                        SubjectKind.LANE to "lane",
                        SubjectKind.FACTORY to "factory",
                        SubjectKind.PLATFORM_CARDS to "platformcards",
                    )
                    .forEach { (kind, wire) -> kind.wire shouldBe wire }
            }
        }
    })
