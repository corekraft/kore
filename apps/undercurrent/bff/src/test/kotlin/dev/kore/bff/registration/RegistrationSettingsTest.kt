package dev.kore.bff.registration

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe

class RegistrationSettingsTest :
    DescribeSpec({
        describe("the registration settings") {
            it("reads the issuer, the key set address and the allowed subjects by their property names") {
                val settings =
                    RegistrationSettings.from { name ->
                        mapOf(
                                "undercurrent.registration.issuer" to "http://127.0.0.1:9443",
                                "undercurrent.registration.jwks" to
                                    "http://127.0.0.1:9443/.well-known/jwks.json",
                                "undercurrent.registration.subjects" to "lanes, undercurrent",
                            )[name]
                    }
                settings shouldBe
                    RegistrationSettings(
                        issuer = "http://127.0.0.1:9443",
                        keySetUrl = "http://127.0.0.1:9443/.well-known/jwks.json",
                        allowedSubjects = setOf("lanes", "undercurrent"),
                    )
            }

            it("allows no subject when the subjects setting is unset, so every request is refused") {
                val settings = RegistrationSettings.from { null }
                settings.allowedSubjects shouldBe emptySet()
            }

            it("refuses every request when the key set address is not an http or https address") {
                val check =
                    registrationCredentialFrom(
                        RegistrationSettings(
                            issuer = "http://127.0.0.1:9443",
                            keySetUrl = "ftp://127.0.0.1/keys",
                            allowedSubjects = setOf("lanes"),
                        )
                    )
                check.accepts("Bearer anything") shouldBe false
            }
        }
    })
