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
import io.kotest.matchers.string.shouldNotBeBlank
import io.kotest.matchers.string.shouldNotContain
import java.time.Duration
import java.time.Instant
import java.util.Date
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()

private fun joined(vararg parts: String): String = parts.joinToString("")

private fun lanesBody(
    key: String = "lanes-requests-1",
    title: String = "First request",
    kind: String = "lane",
    product: String = "undercurrent",
): String =
    """{"schemaVersion":1,"kind":"$kind","product":"$product",""" +
        """"observedAt":"2026-12-23T07:00:00Z",""" +
        """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":0},""" +
        """"requests":[{"key":"$key","title":"$title",""" +
        """"link":"https://github.com/corekraft/kore/issues/8464","station":"received",""" +
        """"spendCents":null,"currency":null,"band":"unknown","sign":"?"}]}"""

private class RecordingAppender(private val result: AppendResult = AppendResult.Appended) :
    RegistrationAppender {
    val received = mutableListOf<JsonNode>()

    override fun append(report: JsonNode): AppendResult {
        received.add(report)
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

private fun routeWith(
    appender: RegistrationAppender,
    log: (String) -> Unit = {},
): RegistrationRoute =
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
        log,
    )

private fun bytes(json: String): ByteArray = json.toByteArray(Charsets.UTF_8)

private fun fieldsOf(json: String): JsonNode = MAPPER.readTree(json)

private fun refusalsOf(json: String): List<Pair<String, String>> {
    val pairs = mutableListOf<Pair<String, String>>()
    for (refusal in fieldsOf(json).get("refusals")) {
        pairs.add(Pair(refusal.get("pointer").asString(), refusal.get("rule").asString()))
    }
    return pairs
}

class RegistrationRouteTest :
    DescribeSpec({
        describe("the registration route") {
            it("answers 404 with the flag off, and does not read the body") {
                val appender = RecordingAppender()
                var reads = 0
                val answer =
                    routeWith(appender).answer(false, null) {
                        reads += 1
                        bytes(lanesBody())
                    }
                answer shouldBe RegistrationAnswer(404)
                reads shouldBe 0
                appender.received.size shouldBe 0
            }

            it("answers 401 with a cause and a fix, and does not read the body") {
                val appender = RecordingAppender()
                var reads = 0
                val answer =
                    routeWith(appender).answer(true, null) {
                        reads += 1
                        bytes(lanesBody())
                    }
                answer.status shouldBe 401
                fieldsOf(answer.json).get("cause").asString().shouldNotBeBlank()
                fieldsOf(answer.json).get("fix").asString().shouldNotBeBlank()
                reads shouldBe 0
                appender.received.size shouldBe 0
            }

            it("answers 202 and appends a full Lanes body with stations and requests once") {
                val appender = RecordingAppender()
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(lanesBody()) }
                answer shouldBe RegistrationAnswer(202)
                appender.received.size shouldBe 1
            }

            it("answers 422 with the pointer and rule of an unknown kind, never the kind's text") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(kind = "owner-jun"))
                    }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/kind" to "enum")
                answer.json shouldNotContain "owner-jun"
                appender.received.size shouldBe 0
            }

            it("answers 422 for a secret path in a title, naming its pointer and rule") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(title = "/home/agent/notes"))
                    }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/requests/0/title" to "redaction")
                answer.json shouldNotContain "/home/agent/notes"
                appender.received.size shouldBe 0
            }

            it("answers 422 for a token in a title, and never echoes the token") {
                val appender = RecordingAppender()
                val token = joined("gh", "s_", "abcdefgh0123456789abcdefgh01234567")
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(title = token))
                    }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/requests/0/title" to "redaction")
                answer.json shouldNotContain token
                appender.received.size shouldBe 0
            }

            it("answers 422 for an address in a title, and never echoes the address") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(title = "100.64.1.2"))
                    }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/requests/0/title" to "redaction")
                answer.json shouldNotContain "100.64.1.2"
                appender.received.size shouldBe 0
            }

            it("answers 422 for an email address in a key, and never echoes the address") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(key = "jane@example.com"))
                    }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/requests/0/key" to "redaction")
                answer.json shouldNotContain "jane@example.com"
                appender.received.size shouldBe 0
            }

            it("answers 422 with a fix for each refusal") {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(kind = "owner-jun", title = "/home/agent/notes"))
                    }
                fieldsOf(answer.json).get("cause").asString().shouldNotBeBlank()
                fieldsOf(answer.json).get("fix").asString().shouldNotBeBlank()
                fieldsOf(answer.json).get("refusals").forEach {
                    it.get("fix").asString().shouldNotBeBlank()
                }
            }

            it("logs the pointer and the rule of each refused field, never the refused text") {
                val lines = mutableListOf<String>()
                routeWith(RecordingAppender(), log = { lines += it }).answer(true, validBearer()) {
                    bytes(lanesBody(kind = "owner-jun"))
                }
                lines.joinToString("\n") shouldContain "/kind"
                lines.joinToString("\n") shouldContain "enum"
                lines.joinToString("\n") shouldNotContain "owner-jun"
            }

            it(
                "refuses a report for a product that the subject may not write, and stores nothing"
            ) {
                val appender = RecordingAppender()
                val answer =
                    routeWith(appender).answer(true, validBearer()) {
                        bytes(lanesBody(product = "pilot-product"))
                    }
                answer.status shouldBe 403
                val refusal = MAPPER.readTree(answer.json)
                refusal.path("rule").asString() shouldBe "product-not-allowed"
                refusal.path("cause").asString().isNotEmpty() shouldBe true
                refusal.path("fix").asString() shouldContain "subject=product"
                appender.received.size shouldBe 0
            }

            it("logs the rule of a refused product, never the product text") {
                val logged = mutableListOf<String>()
                val answer =
                    routeWith(RecordingAppender(), log = { logged.add(it) }).answer(
                        true,
                        validBearer(),
                    ) {
                        bytes(lanesBody(product = "pilot-product"))
                    }
                answer.status shouldBe 403
                logged.joinToString("\n") shouldContain "product-not-allowed"
                logged.joinToString("\n") shouldNotContain "pilot-product"
            }

            it("refuses a token used as a key the layout does not name, and never echoes it") {
                val appender = RecordingAppender()
                val token = joined("gh", "s_", "abcdefgh0123456789abcdefgh01234567")
                val body = lanesBody().replace(""""requests"""", """"$token":"\u0001","requests"""")
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(body) }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/<unknown-field>" to "unknown-field")
                answer.json shouldNotContain token
                appender.received.size shouldBe 0
            }

            it("answers 422 for an observedAt with year 0000, and stores nothing") {
                val appender = RecordingAppender()
                val body = lanesBody().replace("2026-12-23T07:00:00Z", "0000-01-01T00:00:00Z")
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(body) }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/observedAt" to "observed-at-year")
                appender.received.size shouldBe 0
            }

            it("answers 422 for an observedAt far in the future, and stores nothing") {
                val appender = RecordingAppender()
                val body = lanesBody().replace("2026-12-23T07:00:00Z", "9999-01-01T00:00:00Z")
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(body) }
                answer.status shouldBe 422
                refusalsOf(answer.json) shouldBe listOf("/observedAt" to "observed-at-in-future")
                appender.received.size shouldBe 0
            }

            it("answers 413 for a body over 16 KiB, with a cause and a fix, and stores nothing") {
                val appender = RecordingAppender()
                val padded = "x".repeat(16 * 1024 + 1)
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(padded) }
                answer.status shouldBe 413
                fieldsOf(answer.json).get("cause").asString().shouldNotBeBlank()
                fieldsOf(answer.json).get("fix").asString().shouldNotBeBlank()
                appender.received.size shouldBe 0
            }

            it(
                "answers 400 for a body that is not JSON, with a cause and a fix, and stores nothing"
            ) {
                val appender = RecordingAppender()
                val answer = routeWith(appender).answer(true, validBearer()) { bytes("not json {") }
                answer.status shouldBe 400
                fieldsOf(answer.json).get("cause").asString().shouldNotBeBlank()
                fieldsOf(answer.json).get("fix").asString().shouldNotBeBlank()
                appender.received.size shouldBe 0
            }

            it("answers 503 with a cause and a fix when the database is down") {
                val appender =
                    RecordingAppender(AppendResult.Unavailable("The records database is down."))
                val answer = routeWith(appender).answer(true, validBearer()) { bytes(lanesBody()) }
                answer.status shouldBe 503
                fieldsOf(answer.json).get("cause").asString() shouldBe
                    "The records database is down."
                fieldsOf(answer.json).get("fix").asString() shouldBe "Post again in a minute."
            }
        }
    })
