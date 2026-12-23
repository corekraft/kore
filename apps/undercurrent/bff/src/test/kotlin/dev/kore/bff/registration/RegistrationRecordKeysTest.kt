package dev.kore.bff.registration

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotStartWith
import io.kotest.matchers.string.shouldStartWith
import tools.jackson.databind.json.JsonMapper

private const val STAMP = "2026-12-23T06:00:00Z"

private fun reportOf(
    product: String,
    version: Int = 1,
) =
    JsonMapper.builder()
        .build()
        .readTree(
            "{\"schemaVersion\":$version,\"kind\":\"lane\",\"product\":\"$product\"," +
                "\"observedAt\":\"$STAMP\"}"
        )

class RegistrationRecordKeysTest :
    DescribeSpec({
        describe("the keys of a registration record") {
            it("gives a registration subject a key that the lane snapshot never reads") {
                val key = registrationSubjectKey(reportOf("undercurrent"))
                key shouldNotStartWith "lane:"
                key shouldBe "registration/lane/undercurrent"
            }

            it("gives the same version to a replayed body, so the replay is dropped") {
                registrationSourceVersion(reportOf("u")) shouldBe
                    registrationSourceVersion(reportOf("u"))
            }

            it("gives a different version to a different body with the same stamp") {
                registrationSourceVersion(reportOf("u")) shouldBe
                    registrationSourceVersion(reportOf("u"))
                (registrationSourceVersion(reportOf("u")) ==
                    registrationSourceVersion(reportOf("v"))) shouldBe false
            }

            it("starts the version with the schema version of the report") {
                registrationSourceVersion(reportOf("u", version = 3)) shouldStartWith "3-"
            }
        }
    })
