package dev.kore.bff.registration

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import java.time.Instant
import tools.jackson.databind.json.JsonMapper

private val NOW: Instant = Instant.parse("2026-12-28T03:00:00Z")

private fun pointersAndRules(json: String): List<Pair<String, String>> =
    RegistrationCheck.check(JsonMapper.builder().build().readTree(json), NOW).map {
        it.pointer to it.rule
    }

class RegistrationCheckTest :
    DescribeSpec({
        describe("the registration check") {
            it("refuses a NUL character in a value, and names its pointer and rule") {
                pointersAndRules("""{"product":"under\u0000current"}""") shouldBe
                    listOf("/product" to "no-control-character")
            }

            it("refuses a NUL character in a key, and the pointer names the holder of the key") {
                pointersAndRules("""{"notes":{"a\u0000b":1}}""") shouldBe
                    listOf("/notes" to "no-control-character")
            }

            it("refuses a control character inside an array, and names the index") {
                pointersAndRules("""{"items":["ok","a\u0001"]}""") shouldBe
                    listOf("/items/1" to "no-control-character")
            }

            it("accepts a text with no control character") {
                pointersAndRules("""{"product":"undercurrent"}""").shouldBeEmpty()
            }

            it("accepts an observedAt at the current time") {
                pointersAndRules("""{"observedAt":"2026-12-28T03:00:00Z"}""").shouldBeEmpty()
            }

            it("refuses an observedAt with year 0000, and names the year rule") {
                pointersAndRules("""{"observedAt":"0000-01-01T00:00:00Z"}""") shouldBe
                    listOf("/observedAt" to "observed-at-year")
            }

            it("refuses an observedAt far in the future, and names the future rule") {
                pointersAndRules("""{"observedAt":"9999-01-01T00:00:00Z"}""") shouldBe
                    listOf("/observedAt" to "observed-at-in-future")
            }

            it("refuses an observedAt with more than nine fraction digits, as unreadable") {
                pointersAndRules("""{"observedAt":"2026-12-28T03:00:00.0000000001Z"}""") shouldBe
                    listOf("/observedAt" to "observed-at-unreadable")
            }
        }
    })
