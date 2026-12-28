package dev.kore.bff.cockpit

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.ints.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import java.time.Instant
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.ObjectMapper

private const val EVERY_BLOCK_CAP = 65_536
private const val EVERY_BLOCK_ROUTE = "/api/cockpit/snapshot"
private const val EVERY_BLOCK_AT = "2026-12-16T12:00:00Z"
private const val EVERY_BLOCK_NOW = "2026-12-16T12:30:00Z"
private const val EVERY_BLOCK_POSTED = "2026-12-16T12:05:00Z"
private const val EVERY_BLOCK_LEAD = "lane:undercurrent-lead"
private const val EVERY_BLOCK_FLAGS =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true,""" +
        """"undercurrent.cockpit-lane-subjects":true,"undercurrent.cockpit-sandboxes":true,""" +
        """"undercurrent.cockpit-platform-cards":true}"""

private val EVERY_BLOCK_SANDBOXES = listOf("sandbox-a", "sandbox-b", "sandbox-c")
private val EVERY_BLOCK_MAPPER = ObjectMapper()

class SnapshotEveryBlockTest :
    DescribeSpec({
        describe("GET /api/cockpit/snapshot with every block on") {
            it(
                "keeps the answer within 65536 bytes, and a platform card leaves out no sandbox item"
            ) {
                val withoutCards = answerBytes(everyBlockRecords())
                val card = platformCardRecord("p".repeat(EVERY_BLOCK_CAP - withoutCards.size))

                val bytes = answerBytes(everyBlockRecords() + card)
                val answer = EVERY_BLOCK_MAPPER.readTree(bytes)

                bytes.size shouldBeLessThanOrEqual EVERY_BLOCK_CAP
                answer
                    .get("sandboxes")
                    .get("items")
                    .toList()
                    .map { it.get("sandbox").asString() }
                    .shouldContainExactly(EVERY_BLOCK_SANDBOXES)
                answer.get("cardsLeftOut").intValue() shouldBe 1
            }
        }
    })

private fun everyBlockRecords(): List<LatestRecord> =
    listOf(
        LatestRecord(
            1,
            EVERY_BLOCK_LEAD,
            "lane",
            EVERY_BLOCK_MAPPER.readTree("""{"name":"undercurrent-lead"}"""),
            Instant.parse(EVERY_BLOCK_AT),
        ),
        LatestRecord(
            2,
            "registration/lane/undercurrent",
            "lane",
            EVERY_BLOCK_MAPPER.readTree("""{"product":"undercurrent"}"""),
            Instant.parse(EVERY_BLOCK_AT),
        ),
    ) + EVERY_BLOCK_SANDBOXES.mapIndexed { index, name -> sandboxRecord(40L + index, name) }

private fun sandboxRecord(
    id: Long,
    sandbox: String,
): LatestRecord =
    LatestRecord(
        id,
        "registration/sandbox/undercurrent/$sandbox",
        "sandbox",
        EVERY_BLOCK_MAPPER.readTree(
            """{"schemaVersion":1,"kind":"sandbox","observedAt":"$EVERY_BLOCK_AT",""" +
                """"product":"undercurrent","lane":"lane-$sandbox","sandbox":"$sandbox",""" +
                """"state":"working","workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}}"""
        ),
        Instant.parse(EVERY_BLOCK_AT),
    )

private fun platformCardRecord(name: String): LatestRecord =
    LatestRecord(
        60,
        PLATFORM_CARDS_KEY,
        "platformcards",
        EVERY_BLOCK_MAPPER.readTree("""{"cards":[{"name":"$name"}]}"""),
        Instant.parse(EVERY_BLOCK_AT),
    )

private fun answerBytes(records: List<LatestRecord>): ByteArray {
    val view =
        object : LatestView {
            override fun read(): Latest =
                Latest(
                    records,
                    Instant.parse(EVERY_BLOCK_POSTED),
                    mapOf(EVERY_BLOCK_LEAD to Instant.parse(EVERY_BLOCK_NOW)),
                )
        }
    val controller =
        SnapshotController(view, FlagStates { EVERY_BLOCK_FLAGS }) {
            Instant.parse(EVERY_BLOCK_NOW)
        }
    return MockMvcBuilders.standaloneSetup(controller)
        .build()
        .perform(get(EVERY_BLOCK_ROUTE))
        .andReturn()
        .response
        .contentAsByteArray
}
