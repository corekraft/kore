package dev.kore.bff.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import dev.kore.bff.cockpit.AppendResult
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import java.time.Duration
import java.time.Instant
import java.util.Date
import tools.jackson.databind.JsonNode

private const val VALID_REPORT =
    """{"schemaVersion":1,"kind":"lane","product":"undercurrent",""" +
        """"observedAt":"2026-12-23T06:00:00Z"}"""

private class RecordingAppender(private val result: AppendResult = AppendResult.Appended) :
    RegistrationAppender {
    val received = mutableListOf<JsonNode>()

    override fun append(report: JsonNode): AppendResult {
        received += report
        return result
    }
}

private val key: RSAKey = RSAKeyGenerator(2048).keyID("lanes-2026-12").generate()

private fun validBearer(): String {
    val claims =
        JWTClaimsSet.Builder()
            .issuer("http://127.0.0.1:9443")
            .subject("lanes")
            .audience(REGISTRATION_AUDIENCE)
            .issueTime(Date.from(Instant.now()))
            .expirationTime(Date.from(Instant.now().plusSeconds(300)))
            .build()
    val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
    val token = SignedJWT(header, claims).apply { sign(RSASSASigner(key)) }.serialize()
    return "Bearer $token"
}

private fun routeWith(appender: RegistrationAppender): RegistrationRoute =
    RegistrationRoute(
        RegistrationCredentialCheck(
            registrationJwtDecoder(
                CachedKeySet(
                    fetch = { JWKSet(listOf(key.toPublicJWK())) },
                    cooldown = Duration.ZERO,
                ),
                "http://127.0.0.1:9443",
                setOf("lanes"),
            )
        ),
        appender,
    )

private fun bytes(json: String): ByteArray = json.toByteArray(Charsets.UTF_8)

class RegistrationRouteTest :
    DescribeSpec({
        describe("the registration route") {
            it("answers 404 with the flag off, and does not read the body") {
                val appender = RecordingAppender()
                var reads = 0
                val answer =
                    routeWith(appender).answer(false, null) {
                        reads += 1
                        bytes(VALID_REPORT)
                    }
                answer shouldBe RegistrationAnswer(404)
                reads shouldBe 0
                appender.received.size shouldBe 0
            }

            it("answers 401 with no credential, and does not read the body") {
                val appender = RecordingAppender()
                var reads = 0
                val answer =
                    routeWith(appender).answer(true, null) {
                        reads += 1
                        bytes(VALID_REPORT)
                    }
                answer shouldBe RegistrationAnswer(401)
                reads shouldBe 0
                appender.received.size shouldBe 0
            }

            it("answers 202 and appends a valid report once") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) { bytes(VALID_REPORT) }
                answer shouldBe RegistrationAnswer(202)
                appender.received.size shouldBe 1
            }

            it("answers 422 with the pointer and rule of a kind other than lane, not the text") {
                val appender = RecordingAppender()
                val report = VALID_REPORT.replace("\"kind\":\"lane\"", "\"kind\":\"owner-jun\"")
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(report) }
                answer shouldBe
                    RegistrationAnswer(
                        422,
                        """{"refusals":[{"pointer":"/kind","rule":"kind-is-lane"}]}""",
                    )
                answer.json shouldNotContain "owner-jun"
                appender.received.size shouldBe 0
            }

            it("answers 422 for a secret in a product, naming its pointer") {
                val appender = RecordingAppender()
                val report = VALID_REPORT.replace("undercurrent", "ghp_leaked")
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(report) }
                answer.status shouldBe 422
                answer.json shouldContain
                    "{\"pointer\":\"/product\",\"rule\":\"no-secret-in-report\"}"
                answer.json shouldNotContain "ghp_leaked"
                appender.received.size shouldBe 0
            }

            it("answers 413 for a body over 16 KiB, and stores nothing") {
                val appender = RecordingAppender()
                val padded = "x".repeat(16 * 1024 + 1)
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(padded) }
                answer shouldBe RegistrationAnswer(413)
                appender.received.size shouldBe 0
            }

            it("answers 400 for a body that is not JSON, and stores nothing") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) { bytes("not json {") }
                answer shouldBe RegistrationAnswer(400)
                appender.received.size shouldBe 0
            }

            it("answers 503 with the reason when the database is down") {
                val appender =
                    RecordingAppender(AppendResult.Unavailable("The records database is down."))
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(VALID_REPORT) }
                answer shouldBe
                    RegistrationAnswer(503, """{"reason":"The records database is down."}""")
            }
        }
    })
