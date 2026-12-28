package dev.kore.bff.cockpit

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.time.Instant
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()
private val CLOCK_NOW: Instant = Instant.parse("2026-12-28T12:00:00Z")
private const val SANDBOXES_ON =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-sandboxes":true}"""
private const val SANDBOXES_OFF = """{"undercurrent.cockpit-snapshot":true}"""

private class StoredSandboxes(private val records: List<LatestRecord>) : LatestView {
    override fun read(): Latest = Latest(records, lastPostAt = null)
}

private fun storedSandbox(
    recordId: Long,
    sandbox: String,
    state: String = "working",
    observedAt: String = "2026-12-28T11:55:00Z",
): LatestRecord {
    val body =
        """{"schemaVersion":1,"kind":"sandbox","observedAt":"$observedAt","product":"undercurrent",""" +
            """"lane":"sandbox-rows","sandbox":"$sandbox","state":"$state",""" +
            """"workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}}"""
    return LatestRecord(
        recordId = recordId,
        subjectKey = "registration/sandbox/undercurrent/$sandbox",
        kind = "sandbox",
        body = MAPPER.readTree(body),
        observedAt = Instant.parse(observedAt),
    )
}

private fun answerFor(
    records: List<LatestRecord>,
    flags: String,
): Pair<Int, JsonNode?> {
    val response =
        SnapshotController(StoredSandboxes(records), FlagStates { flags }) { CLOCK_NOW }.read()
    return response.statusCode.value() to response.body
}

private fun namesOf(items: JsonNode): List<String> =
    (0 until items.size()).map { items.get(it).path("sandbox").asString() }

class SnapshotSandboxesTest :
    DescribeSpec({
        describe("the snapshot with the sandboxes flag off") {
            it("gives the answer it gave before the flag, with no sandboxes list") {
                val (status, body) =
                    answerFor(listOf(storedSandbox(1, "sandbox-rows-1")), SANDBOXES_OFF)

                status shouldBe 404
                (body?.has("sandboxes") ?: false) shouldBe false
            }
        }

        describe("the snapshot with the sandboxes flag on") {
            it("lists the newest report of each sandbox of one product") {
                val (status, body) =
                    answerFor(
                        listOf(
                            storedSandbox(1, "sandbox-rows-1"),
                            storedSandbox(2, "sandbox-rows-2", observedAt = "2026-12-28T11:58:00Z"),
                        ),
                        SANDBOXES_ON,
                    )

                status shouldBe 200
                val sandboxes = body!!.path("sandboxes")
                sandboxes.path("total").asInt() shouldBe 2
                namesOf(sandboxes.path("items")) shouldBe listOf("sandbox-rows-2", "sandbox-rows-1")
            }

            it("leaves out a sandbox whose newest report says ended") {
                val (_, body) =
                    answerFor(
                        listOf(
                            storedSandbox(1, "sandbox-rows-1"),
                            storedSandbox(2, "sandbox-rows-2", state = "ended"),
                        ),
                        SANDBOXES_ON,
                    )

                val sandboxes = body!!.path("sandboxes")
                sandboxes.path("total").asInt() shouldBe 1
                namesOf(sandboxes.path("items")) shouldBe listOf("sandbox-rows-1")
            }

            it("shows at most twenty items and keeps the true total") {
                val records = (1..25).map { storedSandbox(it.toLong(), "sandbox-rows-$it") }

                val (_, body) = answerFor(records, SANDBOXES_ON)

                val sandboxes = body!!.path("sandboxes")
                sandboxes.path("total").asInt() shouldBe 25
                sandboxes.path("items").size() shouldBe 20
            }
        }
    })
