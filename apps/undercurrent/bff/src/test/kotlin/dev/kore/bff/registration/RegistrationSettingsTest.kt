package dev.kore.bff.registration

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.slf4j.LoggerFactory

class RegistrationSettingsTest :
    DescribeSpec({
        describe("the registration settings") {
            it("reads the issuer, key set address and subjects by their property names") {
                val settings = RegistrationSettings.from { name ->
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
                        senders = RegistrationSenders.parse("lanes, undercurrent"),
                    )
            }

            it("allows no subject when the subjects setting is unset") {
                val settings = RegistrationSettings.from { null }
                settings.senders.subjects shouldBe emptySet()
            }

            it("refuses every request and names the malformed entry of the subjects setting") {
                val settingsLog =
                    LoggerFactory.getLogger("dev.kore.bff.registration.Settings") as Logger
                val appender = ListAppender<ILoggingEvent>().apply { start() }
                settingsLog.addAppender(appender)
                try {
                    val settings = RegistrationSettings.from { name ->
                        mapOf(
                            "undercurrent.registration.issuer" to "http://127.0.0.1:9443",
                            "undercurrent.registration.jwks" to
                                "http://127.0.0.1:9443/.well-known/jwks.json",
                            "undercurrent.registration.subjects" to "lanes=undercurrent,lanes=",
                        )[name]
                    }
                    registrationCredentialFrom(settings).accepts("Bearer anything") shouldBe false
                } finally {
                    settingsLog.detachAppender(appender)
                }
                appender.list.joinToString("\n") { it.formattedMessage } shouldContain "lanes="
            }

            it(
                "refuses every request and logs the key set setting for an address that is not http or https"
            ) {
                val settingsLog =
                    LoggerFactory.getLogger("dev.kore.bff.registration.Settings") as Logger
                val appender = ListAppender<ILoggingEvent>().apply { start() }
                settingsLog.addAppender(appender)
                try {
                    val check =
                        registrationCredentialFrom(
                            RegistrationSettings(
                                issuer = "http://127.0.0.1:9443",
                                keySetUrl = "ftp://127.0.0.1/keys",
                                senders = RegistrationSenders.parse("lanes"),
                            )
                        )
                    check.accepts("Bearer anything") shouldBe false
                } finally {
                    settingsLog.detachAppender(appender)
                }
                appender.list.joinToString("\n") { it.formattedMessage } shouldContain
                    "UNDERCURRENT_REGISTRATION_JWKS"
            }
        }
    })
