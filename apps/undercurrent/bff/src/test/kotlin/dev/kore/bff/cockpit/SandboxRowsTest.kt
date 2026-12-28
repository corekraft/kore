package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import java.time.Instant
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()
private val LIST_NOW: Instant = Instant.parse("2026-12-28T12:00:00Z")

private fun sandboxRecord(
    recordId: Long,
    product: String,
    sandbox: String,
    state: String,
    observedAt: String,
): LatestRecord {
    val body =
        """{"schemaVersion":1,"kind":"sandbox","observedAt":"$observedAt","product":"$product",""" +
            """"lane":"lane-$sandbox","sandbox":"$sandbox","state":"$state",""" +
            """"workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}}"""
    return LatestRecord(
        recordId = recordId,
        subjectKey = "registration/sandbox/$product/$sandbox",
        kind = "sandbox",
        body = MAPPER.readTree(body),
        observedAt = Instant.parse(observedAt),
    )
}

private fun names(list: SandboxList): List<String> =
    list.items.map { it.path("sandbox").asString() }

class SandboxRowsTest :
    DescribeSpec({
        describe("the sandbox list") {
            it("gives each sandbox of one product its own row") {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "working",
                                "2026-12-28T11:50:00Z",
                            ),
                            sandboxRecord(
                                2,
                                "undercurrent",
                                "sandbox-rows-2",
                                "waiting",
                                "2026-12-28T11:55:00Z",
                            ),
                        ),
                        LIST_NOW,
                    )

                list.total shouldBe 2
                names(list) shouldContainExactly listOf("sandbox-rows-2", "sandbox-rows-1")
            }

            it("shows each row with its product, lane, sandbox, state, link, time and stale flag") {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "checked",
                                "2026-12-28T11:50:00Z",
                            )
                        ),
                        LIST_NOW,
                    )

                val row = list.items.single()
                row.path("product").asString() shouldBe "undercurrent"
                row.path("lane").asString() shouldBe "lane-sandbox-rows-1"
                row.path("sandbox").asString() shouldBe "sandbox-rows-1"
                row.path("state").asString() shouldBe "checked"
                row.path("link").asString() shouldBe "https://github.com/corekraft/kore/issues/9477"
                row.path("observedAt").asString() shouldBe "2026-12-28T11:50:00Z"
                row.path("stale").asBoolean() shouldBe false
                row.size() shouldBe 7
            }

            it("leaves out a sandbox whose newest report says ended") {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "ended",
                                "2026-12-28T11:59:00Z",
                            )
                        ),
                        LIST_NOW,
                    )

                list.total shouldBe 0
                list.items.shouldBeEmpty()
            }

            it(
                "leaves out a sandbox silent for 24 hours, and keeps one silent for 23 hours 59 minutes"
            ) {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "working",
                                "2026-12-27T12:00:00Z",
                            ),
                            sandboxRecord(
                                2,
                                "undercurrent",
                                "sandbox-rows-2",
                                "working",
                                "2026-12-27T12:01:00Z",
                            ),
                        ),
                        LIST_NOW,
                    )

                names(list) shouldContainExactly listOf("sandbox-rows-2")
                list.total shouldBe 1
            }

            it("marks a sandbox stale from 90 minutes of silence, and not before") {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "working",
                                "2026-12-28T10:30:01Z",
                            ),
                            sandboxRecord(
                                2,
                                "undercurrent",
                                "sandbox-rows-2",
                                "working",
                                "2026-12-28T10:30:00Z",
                            ),
                        ),
                        LIST_NOW,
                    )

                list.items.associate {
                    it.path("sandbox").asString() to it.path("stale").asBoolean()
                } shouldBe mapOf("sandbox-rows-1" to false, "sandbox-rows-2" to true)
            }

            it("shows the newest twenty and keeps the true total") {
                val records =
                    (1..25).map { index ->
                        val minute = (index % 60).toString().padStart(2, '0')
                        sandboxRecord(
                            index.toLong(),
                            "undercurrent",
                            "sandbox-rows-$index",
                            "working",
                            "2026-12-28T11:$minute:00Z",
                        )
                    }

                val list = SandboxRows.of(records, LIST_NOW)

                list.total shouldBe 25
                list.items.size shouldBe 20
                list.items.first().path("sandbox").asString() shouldBe "sandbox-rows-25"
            }

            it(
                "leaves out one stored record that does not fit the layout, and counts it as not shown"
            ) {
                val list =
                    SandboxRows.of(
                        listOf(
                            sandboxRecord(
                                1,
                                "undercurrent",
                                "sandbox-rows-1",
                                "working",
                                "2026-12-28T11:59:00Z",
                            ),
                            sandboxRecord(
                                2,
                                "undercurrent",
                                "sandbox-rows-2",
                                "sleeping",
                                "2026-12-28T11:58:00Z",
                            ),
                        ),
                        LIST_NOW,
                    )

                names(list) shouldContainExactly listOf("sandbox-rows-1")
                list.total shouldBe 2
            }
        }
    })
