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
import tools.jackson.databind.json.JsonMapper

private const val VALID_REPORT =
    """{"schemaVersion":1,"kind":"lane","product":"undercurrent",""" +
        """"observedAt":"2026-12-23T06:00:00Z","stations":{"received":1}}"""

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
            it("answers 404 with the flag off, before it reads the credential or the body") {
                val appender = RecordingAppender()
                val answer = routeWith(appender).answer(false, null, bytes(VALID_REPORT))
                answer shouldBe RegistrationAnswer(404)
                appender.received.size shouldBe 0
            }

            it("answers 401 with no credential, and stores nothing") {
                val appender = RecordingAppender()
                val answer = routeWith(appender).answer(true, null, bytes(VALID_REPORT))
                answer shouldBe RegistrationAnswer(401)
                appender.received.size shouldBe 0
            }

            it("answers 202 and appends a valid report once") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer(), bytes(VALID_REPORT))
                answer shouldBe RegistrationAnswer(202)
                appender.received.size shouldBe 1
            }

            it("answers 422 with the pointer and the rule of an unknown kind, never the refused text") {
                val appender = RecordingAppender()
                val report = VALID_REPORT.replace("\"kind\":\"lane\"", "\"kind\":\"owner-jun\"")
                val answer = routeWith(appender).answer(true, validBearer(), bytes(report))
                answer shouldBe
                    RegistrationAnswer(
                        422,
                        """{"refusals":[{"pointer":"/kind","rule":"subject-kind-closed-list"}]}""",
                    )
                answer.json shouldNotContain "owner-jun"
                appender.received.size shouldBe 0
            }

            it("answers 422 for an email, an address or a token in a report, naming each pointer") {
                val appender = RecordingAppender()
                val report =
                    VALID_REPORT.replace(
                        "\"stations\":{\"received\":1}",
                        """"stations":{"received":1},"title":"ghp_leaked","owner":"a@b.co","host":"100.64.1.2"""",
                    )
                val answer = routeWith(appender).answer(true, validBearer(), bytes(report))
                answer.status shouldBe 422
                answer.json shouldContain "\"pointer\":\"/title\",\"rule\":\"no-secret-in-report\""
                answer.json shouldNotContain "ghp_leaked"
                answer.json shouldNotContain "a@b.co"
                answer.json shouldNotContain "100.64.1.2"
                appender.received.size shouldBe 0
            }

            it("answers 422 with the rule for a body over 16 KiB, and stores nothing") {
                val appender = RecordingAppender()
                val padded = "x".repeat(16 * 1024 + 1)
                val answer = routeWith(appender).answer(true, validBearer(), bytes(padded))
                answer shouldBe
                    RegistrationAnswer(
                        422,
                        """{"refusals":[{"pointer":"","rule":"report-at-most-16-kib"}]}""",
                    )
                appender.received.size shouldBe 0
            }
        }
    })
