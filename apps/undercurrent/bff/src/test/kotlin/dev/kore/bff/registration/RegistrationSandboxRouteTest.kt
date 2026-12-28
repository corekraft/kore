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

private val MAPPER = JsonMapper.builder().build()
private const val SANDBOX_LAYOUT_CAUSE =
    "The body breaks the sandbox report layout. Each refusal names its pointer and rule."
private const val LANE_LAYOUT_CAUSE =
    "The body breaks the lane subject layout. Each refusal names its pointer and rule."

private const val VALID_SANDBOX =
    """{"schemaVersion":1,"kind":"sandbox","observedAt":"2026-12-27T09:00:00Z",""" +
        """"product":"undercurrent","lane":"sandbox-rows","sandbox":"sandbox-rows-1",""" +
        """"state":"working","workItem":{"link":"https://github.com/corekraft/kore/issues/9477"}}"""

private class RecordingSandboxAppender : RegistrationAppender {
    val received = mutableListOf<JsonNode>()

    override fun append(report: JsonNode): AppendResult {
        received.add(report)
        return AppendResult.Appended
    }
}

private val key: RSAKey = RSAKeyGenerator(2048).keyID("lanes-sandbox").generate()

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
            ),
            RegistrationSenders.parse("lanes=undercurrent"),
        ),
        appender,
    )

private fun bytes(json: String): ByteArray = json.toByteArray(Charsets.UTF_8)

class RegistrationSandboxRouteTest :
    DescribeSpec({
        describe("the route with the sandboxes flag on") {
            it("accepts a sandbox report with a valid token and stores it") {
                val appender = RecordingSandboxAppender()

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes(VALID_SANDBOX)
                    }

                answer.status shouldBe 202
                appender.received.single().path("kind").asString() shouldBe "sandbox"
            }

            it("refuses a sandbox report with no token with 401, and stores nothing") {
                val appender = RecordingSandboxAppender()

                val answer =
                    routeWith(appender).answer(true, null, sandboxesOn = true) {
                        bytes(VALID_SANDBOX)
                    }

                answer.status shouldBe 401
                appender.received.size shouldBe 0
            }

            it("refuses a sandbox report for a product that the subject may not write, with 403") {
                val appender = RecordingSandboxAppender()
                val other =
                    VALID_SANDBOX.replace(
                        """"product":"undercurrent"""",
                        """"product":"delivery-probe"""",
                    )

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes(other)
                    }

                answer.status shouldBe 403
                appender.received.size shouldBe 0
            }

            it(
                "refuses a sandbox state that the layout does not list, with 422 that names the pointer"
            ) {
                val appender = RecordingSandboxAppender()
                val sleeping =
                    VALID_SANDBOX.replace(""""state":"working"""", """"state":"sleeping"""")

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes(sleeping)
                    }

                answer.status shouldBe 422
                answer.json shouldContain "/state"
                appender.received.size shouldBe 0
            }

            it("names the sandbox report layout in the cause of a refused sandbox report") {
                val appender = RecordingSandboxAppender()
                val sleeping =
                    VALID_SANDBOX.replace(""""state":"working"""", """"state":"sleeping"""")

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes(sleeping)
                    }

                answer.status shouldBe 422
                MAPPER.readTree(answer.json).path("cause").asString() shouldBe SANDBOX_LAYOUT_CAUSE
            }

            it("answers 400 to a body that is not JSON, with a fix that names both layouts") {
                val appender = RecordingSandboxAppender()

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes("not json {")
                    }

                val fields = MAPPER.readTree(answer.json)
                answer.status shouldBe 400
                fields.path("cause").asString() shouldBe "The body is not JSON."
                fields.path("fix").asString() shouldContain "lane subject layout"
                fields.path("fix").asString() shouldContain "sandbox report layout"
                appender.received.size shouldBe 0
            }

            it("refuses a sandbox report with an unknown field with 422, and shows no field name") {
                val appender = RecordingSandboxAppender()
                val coloured = VALID_SANDBOX.replace(""""state":""", """"colour":"red","state":""")

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = true) {
                        bytes(coloured)
                    }

                answer.status shouldBe 422
                answer.json shouldContain "unknown-field"
                answer.json shouldNotContain "colour"
                appender.received.size shouldBe 0
            }
        }

        describe("the route with the sandboxes flag off") {
            it("answers a sandbox report as it answers today, with 422 for its kind") {
                val appender = RecordingSandboxAppender()

                val answer =
                    routeWith(appender).answer(true, validBearer(), sandboxesOn = false) {
                        bytes(VALID_SANDBOX)
                    }

                answer.status shouldBe 422
                answer.json shouldContain "/kind"
                MAPPER.readTree(answer.json).path("cause").asString() shouldBe LANE_LAYOUT_CAUSE
                appender.received.size shouldBe 0
            }
        }
    })
