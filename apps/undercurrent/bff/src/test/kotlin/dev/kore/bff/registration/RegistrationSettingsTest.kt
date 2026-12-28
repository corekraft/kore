package dev.kore.bff.registration

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import dev.kore.bff.cockpit.AppendResult
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.time.Instant
import java.util.Date
import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode

private fun signedLanesToken(): String {
    val key = RSAKeyGenerator(2048).keyID("lanes-2026-12").generate()
    val claims =
        JWTClaimsSet.Builder()
            .issuer("http://127.0.0.1:9443")
            .subject("lanes")
            .audience(listOf(REGISTRATION_AUDIENCE))
            .issueTime(Date.from(Instant.now()))
            .expirationTime(Date.from(Instant.now().plusSeconds(300)))
            .build()
    return SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build(), claims)
        .apply { sign(RSASSASigner(key)) }
        .serialize()
}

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
                    val route =
                        RegistrationRoute(
                            registrationCredentialFrom(settings),
                            object : RegistrationAppender {
                                override fun append(report: JsonNode): AppendResult =
                                    error("The route stored a report it must refuse.")
                            },
                        )
                    route
                        .answer(flagOn = true, authorization = "Bearer ${signedLanesToken()}") {
                            ByteArray(0)
                        }
                        .status shouldBe 401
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
                    val settings =
                        RegistrationSettings(
                            issuer = "http://127.0.0.1:9443",
                            keySetUrl = "ftp://127.0.0.1/keys",
                            senders = RegistrationSenders.parse("lanes"),
                        )
                    val route =
                        RegistrationRoute(
                            registrationCredentialFrom(settings),
                            object : RegistrationAppender {
                                override fun append(report: JsonNode): AppendResult =
                                    error("The route stored a report it must refuse.")
                            },
                        )
                    route
                        .answer(flagOn = true, authorization = "Bearer ${signedLanesToken()}") {
                            ByteArray(0)
                        }
                        .status shouldBe 401
                } finally {
                    settingsLog.detachAppender(appender)
                }
                appender.list.joinToString("\n") { it.formattedMessage } shouldContain
                    "UNDERCURRENT_REGISTRATION_JWKS"
            }
        }
    })
