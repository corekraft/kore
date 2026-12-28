package dev.kore.bff.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import dev.kore.bff.PostgresForTests
import dev.kore.bff.cockpit.JdbcLatestView
import dev.kore.bff.cockpit.SNAPSHOT_PATH
import dev.kore.bff.cockpit.SnapshotController
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.withPool
import io.kotest.assertions.withClue
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.time.Duration
import java.time.Instant
import java.util.Date
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()
private const val TICKET = "https://github.com/corekraft/kore/issues/8708"
private const val CLOCK_NOW = "2026-12-28T09:30:00Z"
private const val REGISTERED_REPORT =
    """{"schemaVersion":1,"kind":"lane","product":"undercurrent",""" +
        """"observedAt":"2026-12-23T07:00:00Z",""" +
        """"stations":{"received":1,"grilling":0,"specced":2,"delivering":1,"live":3},""" +
        """"requests":[{"key":"lanes-requests-1","title":"Ship the lane row","link":"$TICKET",""" +
        """"station":"specced","spendCents":null,"currency":null,"band":"normal","sign":"ok"}]}"""
private const val LANES_AND_LANE_SUBJECTS_ON =
    """{"undercurrent.cockpit-snapshot":true,"undercurrent.cockpit-lanes":true,""" +
        """"undercurrent.cockpit-lane-subjects":true}"""
private const val LANE_SUBJECTS_OFF = """{"undercurrent.cockpit-snapshot":true}"""

private val testKey: RSAKey = RSAKeyGenerator(2048).keyID("lanes-test").generate()

private fun testBearer(): String {
    val claims =
        JWTClaimsSet.Builder()
            .issuer("http://127.0.0.1:9443")
            .subject("lanes")
            .audience(REGISTRATION_AUDIENCE)
            .issueTime(Date.from(Instant.now()))
            .expirationTime(Date.from(Instant.now().plusSeconds(300)))
            .build()
    val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(testKey.keyID).build()
    val token = SignedJWT(header, claims).apply { sign(RSASSASigner(testKey)) }.serialize()
    return "Bearer $token"
}

private fun registrationRoute(appender: RegistrationRecordAppender): RegistrationRoute =
    RegistrationRoute(
        RegistrationCredentialCheck(
            registrationJwtDecoder(
                CachedKeySet(
                    fetch = { JWKSet(listOf(testKey.toPublicJWK())) },
                    cooldown = Duration.ZERO,
                ),
                "http://127.0.0.1:9443",
                setOf("lanes"),
            ),
            RegistrationSenders.parse("lanes=undercurrent"),
        ),
        appender,
    )

private fun snapshotAnswer(
    view: JdbcLatestView,
    flags: String,
): JsonNode {
    val result =
        MockMvcBuilders.standaloneSetup(
                SnapshotController(view, FlagStates { flags }) { Instant.parse(CLOCK_NOW) }
            )
            .build()
            .perform(get(SNAPSHOT_PATH))
            .andReturn()
    return MAPPER.readTree(result.response.contentAsString)
}

class RegistrationToSnapshotTest :
    DescribeSpec({
        describe("a lane subject from a registration call, read back by the snapshot") {
            it(
                "shows the lane with its stations and its ticket in laneSubjects, and not in lanes"
            ) {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val answer =
                        registrationRoute(RegistrationRecordAppender(pool)).answer(
                            true,
                            testBearer(),
                        ) {
                            REGISTERED_REPORT.toByteArray()
                        }
                    withClue(answer.json) { answer.status shouldBe 202 }

                    val view = JdbcLatestView(pool)
                    val answerJson = snapshotAnswer(view, LANES_AND_LANE_SUBJECTS_ON)

                    val subject = answerJson.get("laneSubjects").single()
                    subject.get("product").asString() shouldBe "undercurrent"
                    subject.get("stations").get("live").asInt() shouldBe 3
                    subject.get("requests").single().get("link").asString() shouldBe TICKET
                    answerJson.get("lanes").size() shouldBe 0
                }
            }

            it("answers 404 for the same stored report while the lane subjects flag is off") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val registration =
                        registrationRoute(RegistrationRecordAppender(pool)).answer(
                            true,
                            testBearer(),
                        ) {
                            REGISTERED_REPORT.toByteArray()
                        }
                    withClue(registration.json) { registration.status shouldBe 202 }

                    val result =
                        MockMvcBuilders.standaloneSetup(
                                SnapshotController(
                                    JdbcLatestView(pool),
                                    FlagStates { LANE_SUBJECTS_OFF },
                                ) {
                                    Instant.parse(CLOCK_NOW)
                                }
                            )
                            .build()
                            .perform(get(SNAPSHOT_PATH))
                            .andReturn()

                    result.response.status shouldBe 404
                }
            }
        }
    })
