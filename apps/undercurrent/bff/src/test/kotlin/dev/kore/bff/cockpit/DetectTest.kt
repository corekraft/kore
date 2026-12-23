package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()

private fun fixture(name: String): JsonNode =
    MAPPER.readTree(
        DetectTest::class.java.getResourceAsStream("/cockpit/idea-changes/$name.json")!!.use {
            it.readBytes().decodeToString()
        }
    )

private class FakeLatestLookup(
    private val records: Map<Triple<String, String, String>, LatestIdeaRecord>,
    private val storedVersions: Set<String>,
) : LatestLookup {
    override fun byAlias(service: String, kind: String, name: String): LatestIdeaRecord? =
        records[Triple(service, kind, name)]

    override fun hasChangeSet(version: String): Boolean = version in storedVersions
}

private fun detectFixture(
    fixture: JsonNode,
    storedVersions: Set<String> = emptySet(),
): Detection {
    val source = fixture.get("source")
    val latest =
        fixture.get("latest").associate { entry ->
            Triple(
                entry.get("service").asString(),
                entry.get("aliasKind").asString(),
                entry.get("aliasName").asString(),
            ) to
                LatestIdeaRecord(
                    recordId = entry.get("recordId").asLong(),
                    subjectKey = entry.get("subjectKey").asString(),
                    kind = entry.get("kind").asString(),
                    body = entry.get("body"),
                    observedAt = entry.get("observedAt").asString(),
                )
        }
    return detect(
        previous = null,
        next = Snapshot(fixture.get("next")),
        source = Source(source.get("file").asString(), source.get("version").asString()),
        lookup = FakeLatestLookup(latest, storedVersions),
    )
}

class DetectTest :
    DescribeSpec({
        describe("the idea change records of a snapshot post") {
            it("gives one created record for an idea with no latest record") {
                val fixture = fixture("created")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("gives a changed record when the title differs from the latest record") {
                val fixture = fixture("changed")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("gives a changed record when only the goal differs from the latest record") {
                val fixture = fixture("goal-changed")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("gives a stateChanged record when only the state differs from the latest record") {
                val fixture = fixture("state-changed")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("finds the latest record of an idea by a ticket alias") {
                val fixture = fixture("ticket-alias")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("gives no record for an idea that matches its latest record") {
                detectFixture(fixture("unchanged")).records.shouldBeEmpty()
            }

            it("gives no record for a late post whose subject has a newer record") {
                detectFixture(fixture("late-retry")).records.shouldBeEmpty()
            }

            it("reports a conflict and appends nothing when strong aliases point to two subjects") {
                val detection = detectFixture(fixture("alias-conflict"))

                detection.records.shouldBeEmpty()
                detection.conflicts shouldBe
                    listOf(
                        AliasConflict(
                            title = "Show the change feed",
                            subjectKeys =
                                listOf(
                                    "undercurrent:idea:01JCHANGEFEED00000000001",
                                    "undercurrent:idea:01JCHANGEFEED00000000004",
                                ),
                        )
                    )
            }

            it("joins an idea by title only within its service and never past a strong alias") {
                val fixture = fixture("title-refusals")

                detectFixture(fixture).records.map { it.body() } shouldBe
                    fixture.get("expect").toList()
            }

            it("gives no record for any idea of a source version whose change set is stored") {
                detectFixture(fixture("title-refusals"), storedVersions = setOf("8f1c2a4"))
                    .records
                    .shouldBeEmpty()
            }

            it("keeps the text of each change record free of redacted fragments") {
                for (name in listOf("created", "changed", "state-changed", "title-refusals")) {
                    for (record in detectFixture(fixture(name)).records) {
                        findSecrets(record.body()).shouldBeEmpty()
                    }
                }
            }
        }
    })
