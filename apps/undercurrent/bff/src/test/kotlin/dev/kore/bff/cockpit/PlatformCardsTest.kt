package dev.kore.bff.cockpit

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper

private const val POST_TIME = "2026-12-16T12:05:00Z"
private const val THREE_HOURS_BEFORE = "2026-12-16T09:05:00Z"
private val MAPPER = ObjectMapper()

private fun postOf(vararg services: String): JsonNode {
    val post = MAPPER.createObjectNode()
    post.put("observedAt", POST_TIME)
    post.putArray("plans")
    val list = post.putArray("services")
    services.forEach { list.add(MAPPER.readTree(it)) }
    return post
}

private fun serviceOf(
    name: String,
    featureAsOf: String,
    uptimeAsOf: String,
): String =
    """{"name":"$name","ideas":[],"features":[{"name":"new-search","asOf":"$featureAsOf"}],""" +
        """"uptime":{"kore-nonprod":{"state":"unknown","asOf":"$uptimeAsOf"}}}"""

class PlatformCardsTest :
    DescribeSpec({
        describe("the store of the platform cards") {
            it("takes out an asOf that equals the time of the post") {
                val card =
                    PlatformCards.storedOf(postOf(serviceOf("Flagger", POST_TIME, POST_TIME)))
                        .single()

                card.get("features").single().has("asOf") shouldBe false
                card.get("uptime").get("kore-nonprod").has("asOf") shouldBe false
            }

            it("keeps an asOf that is older than the time of the post") {
                val card =
                    PlatformCards.storedOf(
                            postOf(serviceOf("Flagger", POST_TIME, THREE_HOURS_BEFORE))
                        )
                        .single()

                card.get("uptime").get("kore-nonprod").get("asOf").asString() shouldBe
                    THREE_HOURS_BEFORE
                card.get("features").single().has("asOf") shouldBe false
            }
        }
    })
