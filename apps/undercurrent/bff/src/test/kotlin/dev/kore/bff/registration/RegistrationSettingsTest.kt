package dev.kore.bff.registration

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import dev.kore.bff.cockpit.AppendResult
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.net.InetSocketAddress
import java.time.Instant
import java.util.Date
import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode

private const val ISSUER_URL = "http://127.0.0.1:9443"
private const val KEY_SET_PATH = "/.well-known/jwks.json"

private fun lanesKey(): RSAKey = RSAKeyGenerator(2048).keyID("lanes-2026-12").generate()

private fun signedLanesToken(key: RSAKey = lanesKey()): String {
    val claims =
        JWTClaimsSet.Builder()
            .issuer(ISSUER_URL)
            .subject("lanes")
            .audience(listOf(REGISTRATION_AUDIENCE))
            .issueTime(Date.from(Instant.now()))
            .expirationTime(Date.from(Instant.now().plusSeconds(300)))
            .build()
    return SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build(), claims)
        .apply { sign(RSASSASigner(key)) }
        .serialize()
}

private fun <T> servingKeySet(
    keys: JWKSet,
    block: (keySetUrl: String) -> T,
): T {
    val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    server.createContext(KEY_SET_PATH) { exchange ->
        val body = keys.toString().toByteArray()
        exchange.sendResponseHeaders(200, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }
    server.start()
    try {
        return block("http://127.0.0.1:${server.address.port}$KEY_SET_PATH")
    } finally {
        server.stop(0)
    }
}

private fun settingsWith(
    keySetUrl: String,
    subjects: String,
): RegistrationSettings = RegistrationSettings.from { name ->
    mapOf(
        "undercurrent.registration.issuer" to ISSUER_URL,
        "undercurrent.registration.jwks" to keySetUrl,
        "undercurrent.registration.subjects" to subjects,
    )[name]
}

private fun routeFor(settings: RegistrationSettings): RegistrationRoute =
    RegistrationRoute(
        registrationCredentialFrom(settings),
        object : RegistrationAppender {
            override fun append(report: JsonNode): AppendResult =
                error("The route stored a report it must refuse.")
        },
    )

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

            it(
                "refuses a correctly signed token when a subjects entry is malformed, and accepts it without that entry"
            ) {
                val key = lanesKey()
                val token = "Bearer ${signedLanesToken(key)}"
                servingKeySet(JWKSet(listOf(key.toPublicJWK()))) { keySetUrl ->
                    registrationCredentialFrom(settingsWith(keySetUrl, "lanes=undercurrent"))
                        .accepts(token) shouldBe true

                    val settingsLog =
                        LoggerFactory.getLogger("dev.kore.bff.registration.Settings") as Logger
                    val appender = ListAppender<ILoggingEvent>().apply { start() }
                    settingsLog.addAppender(appender)
                    try {
                        routeFor(settingsWith(keySetUrl, "lanes=undercurrent,lanes="))
                            .answer(flagOn = true, authorization = token) { ByteArray(0) }
                            .status shouldBe 401
                    } finally {
                        settingsLog.detachAppender(appender)
                    }
                    appender.list.joinToString("\n") { it.formattedMessage } shouldContain "lanes="
                }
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
