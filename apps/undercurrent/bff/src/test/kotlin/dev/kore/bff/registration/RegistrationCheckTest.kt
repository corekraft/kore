package dev.kore.bff.registration

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.string.shouldNotContain
import tools.jackson.databind.json.JsonMapper

private const val STAMP = "2026-12-23T06:00:00Z"

private fun report(
    product: String = "undercurrent",
    kind: String = "lane",
    stamp: String = STAMP,
    version: String = "1",
    extra: String = "",
): String =
    "{\"schemaVersion\":$version,\"kind\":\"$kind\",\"product\":\"$product\"," +
        "\"observedAt\":\"$stamp\"$extra}"

private fun refusalsOf(json: String): List<RegistrationRefusal> =
    RegistrationCheck.check(JsonMapper.builder().build().readTree(json))

class RegistrationCheckTest :
    DescribeSpec({
        describe("the registration check") {
            it("accepts a lane report with a slug product, a stamp and a version in range") {
                refusalsOf(report()).shouldBeEmpty()
            }

            it("refuses a kind other than lane, and names the pointer and the rule") {
                refusalsOf(report(kind = "idea"))
                    .shouldContain(RegistrationRefusal("/kind", "kind-is-lane"))
            }

            it("refuses an unknown field, and never echoes its name") {
                val refusals = refusalsOf(report(extra = ",\"owner-jun\":1"))
                refusals.shouldContain(RegistrationRefusal("", "unknown-field"))
                refusals.toString() shouldNotContain "owner-jun"
            }

            it("refuses an email in a key, and the pointer names the holder, never the key") {
                val refusals = refusalsOf(report(extra = ",\"notes\":{\"jane@example.com\":1}"))
                refusals.shouldContain(
                    RegistrationRefusal("/notes", "no-address-or-email-in-report")
                )
                refusals.toString() shouldNotContain "jane@example.com"
            }

            it("refuses a token-shaped key, and the pointer names the root") {
                refusalsOf(report(extra = ",\"ghp_abc\":1"))
                    .shouldContain(RegistrationRefusal("", "no-secret-in-report"))
            }

            it("refuses a JSON web token in a value") {
                val token = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJsYW5lcyJ9.c2ln"
                refusalsOf(report(product = token))
                    .shouldContain(RegistrationRefusal("/product", "no-token-in-report"))
            }

            it("refuses a GitHub or a Vault token prefix in a value") {
                refusalsOf(report(product = "ghs_abcdef"))
                    .shouldContain(RegistrationRefusal("/product", "no-token-in-report"))
                refusalsOf(report(product = "hvs.abcdef"))
                    .shouldContain(RegistrationRefusal("/product", "no-token-in-report"))
            }

            it("refuses an IPv6 address and an IPv4 address in a value") {
                refusalsOf(report(product = "2001:db8::1"))
                    .shouldContain(RegistrationRefusal("/product", "no-address-or-email-in-report"))
                refusalsOf(report(product = "100.64.1.2"))
                    .shouldContain(RegistrationRefusal("/product", "no-address-or-email-in-report"))
            }

            it("refuses a NUL character in a value") {
                val product = "under\\u0000current"
                refusalsOf(report(product = product))
                    .shouldContain(RegistrationRefusal("/product", "no-control-character"))
            }

            it("refuses an observed stamp that is not an RFC 3339 instant") {
                for (stamp in listOf("abc", "infinity", "now")) {
                    refusalsOf(report(stamp = stamp))
                        .shouldContain(RegistrationRefusal("/observedAt", "observed-at-rfc3339"))
                }
            }

            it("refuses a schema version that is huge, zero, or missing") {
                val huge = "1000000000000000000000000000000"
                refusalsOf(report(version = huge))
                    .shouldContain(RegistrationRefusal("/schemaVersion", "schema-version-range"))
                refusalsOf(report(version = "0"))
                    .shouldContain(RegistrationRefusal("/schemaVersion", "schema-version-range"))
                val missing = "{\"kind\":\"lane\",\"product\":\"undercurrent\","
                refusalsOf(missing + "\"observedAt\":\"$STAMP\"}")
                    .shouldContain(RegistrationRefusal("/schemaVersion", "schema-version-range"))
            }
        }
    })
