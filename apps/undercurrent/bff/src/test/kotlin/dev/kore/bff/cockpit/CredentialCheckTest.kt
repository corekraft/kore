package dev.kore.bff.cockpit

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.get
import dev.kore.bff.port
import dev.kore.bff.signin.FakeIssuer
import dev.kore.bff.startApp
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import java.util.Date
import org.slf4j.LoggerFactory
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

private val publisherKey: RSAKey = RSAKeyGenerator(2048).keyID("publisher-test").generate()
private val otherKey: RSAKey = RSAKeyGenerator(2048).keyID("other-test").generate()
private const val INGEST_ON = """{"undercurrent.cockpit-ingest":true}"""
private const val INGEST_OFF = """{"undercurrent.cockpit-ingest":false}"""
private const val INGEST_AND_FACTORY_ON =
    """{"undercurrent.cockpit-ingest":true,"undercurrent.cockpit-factory":true}"""
private const val INGEST_AND_MANDATE_VALUES_ON =
    """{"undercurrent.cockpit-ingest":true,"undercurrent.cockpit-mandate-values":true}"""

private data class Claims(
    val issuer: String = PUBLISHER_ISSUER,
    val audience: String = PUBLISHER_AUDIENCE,
    val repository: String = PUBLISHER_REPOSITORY,
    val ref: String = PUBLISHER_REF,
    val workflowRef: String = PUBLISHER_WORKFLOW_REF,
    val expiresAt: Instant = Instant.now().plusSeconds(300),
) {
    fun toJwt(): JWTClaimsSet =
        JWTClaimsSet.Builder()
            .issuer(issuer)
            .subject("repo:corekraft/kore:ref:refs/heads/main")
            .audience(audience)
            .issueTime(Date.from(Instant.now()))
            .expirationTime(Date.from(expiresAt))
            .claim("repository", repository)
            .claim("ref", ref)
            .claim("workflow_ref", workflowRef)
            .build()
}

private fun signed(
    key: RSAKey,
    claims: JWTClaimsSet,
): String {
    val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
    return SignedJWT(header, claims).apply { sign(RSASSASigner(key)) }.serialize()
}

private fun localCheck(): PublisherCredentialCheck =
    PublisherCredentialCheck(
        NimbusJwtDecoder.withPublicKey(publisherKey.toRSAPublicKey()).build().apply {
            setJwtValidator(publisherValidator())
        }
    )

private val ALL_WELL: String = File("../schema/fixtures/all-well.json").readText()

private fun snapshotText(edit: ObjectNode.() -> Unit = {}): String =
    (JsonMapper.builder().build().readTree(ALL_WELL) as ObjectNode).apply(edit).toString()

private fun snapshotWithMandateOpenPulls(openPulls: String): String = snapshotText {
    val mandates =
        """[{"name":"Undercurrent","label":"tier:now-1","tickets":{"closed":12,"total":20},""" +
            """"openPulls":$openPulls,"oldestOpenPullHours":30,""" +
            """"lastMergedAt":"2026-12-16T08:10:00Z"}]"""
    set("mandates", JsonMapper.builder().build().readTree(mandates))
}

private val WITH_FACTORY: String = File("../schema/fixtures/snapshot-with-factory.json").readText()

private fun withoutRunAddresses(): String =
    (JsonMapper.builder().build().readTree(WITH_FACTORY) as ObjectNode)
        .apply {
            (get("factory").get("main") as ObjectNode).apply {
                remove("fullRunUrl")
                remove("pushRunUrl")
            }
        }
        .toString()

private class PostRecorder : RecordAppender {
    val posts = mutableListOf<SnapshotPost>()

    override fun append(post: SnapshotPost): AppendResult {
        posts += post
        return AppendResult.Appended
    }
}

private fun mockMvcFor(
    stateFile: String,
    route: IngestRoute? = IngestRoute(PostRecorder()),
): MockMvc =
    MockMvcBuilders.standaloneSetup(
            CockpitIngestController(localCheck(), FlagStates { stateFile }, route)
        )
        .build()

private fun MockMvc.postSnapshot(
    authorization: String?,
    body: String = ALL_WELL,
): MvcResult {
    val request =
        post("/api/cockpit/snapshots").contentType(MediaType.APPLICATION_JSON).content(body)
    if (authorization != null) request.header(HttpHeaders.AUTHORIZATION, authorization)
    return perform(request).andReturn()
}

private fun ConfigurableApplicationContext.postWithoutCredential(): HttpResponse<String> {
    val request =
        HttpRequest.newBuilder(URI.create("http://localhost:${port()}/api/cockpit/snapshots"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("{}"))
    return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString())
}

private fun logLinesFor(vararg authorizations: String): List<String> {
    val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    val previousLevel = root.level
    val appender = ListAppender<ILoggingEvent>().apply { start() }
    root.level = Level.DEBUG
    root.addAppender(appender)
    try {
        val mvc = mockMvcFor(INGEST_ON)
        authorizations.forEach { mvc.postSnapshot(it) }
    } finally {
        root.detachAppender(appender)
        root.level = previousLevel
    }
    return appender.list.map { event ->
        event.formattedMessage + " " + (event.throwableProxy?.message.orEmpty())
    }
}

private fun payloadOf(token: String): String = token.split(".")[1]

class CredentialCheckTest :
    DescribeSpec({
        describe("POST /api/cockpit/snapshots with the ingest flag on") {
            it("refuses a post that carries no token with 401") {
                mockMvcFor(INGEST_ON).postSnapshot(authorization = null).response.status shouldBe
                    401
            }

            it("refuses a token that the publisher's key did not sign, with 401") {
                val forged = signed(otherKey, Claims().toJwt())

                mockMvcFor(INGEST_ON).postSnapshot("Bearer $forged").response.status shouldBe 401
            }

            val rejectedClaims: List<Pair<String, JWTClaimsSet>> =
                listOf(
                    "refuses a token from another issuer with 401" to
                        Claims(issuer = "https://example.com").toJwt(),
                    "refuses a token whose audience is not undercurrent-cockpit with 401" to
                        Claims(audience = "some-other-audience").toJwt(),
                    "refuses a token from another repository with 401" to
                        Claims(repository = "corekraft/undercurrent").toJwt(),
                    "refuses a token from a ref other than main with 401" to
                        Claims(ref = "refs/heads/feature").toJwt(),
                    "refuses a token from another workflow file with 401" to
                        Claims(
                                workflowRef =
                                    "corekraft/kore/.github/workflows/other.yml@refs/heads/main"
                            )
                            .toJwt(),
                    "refuses an expired token with 401" to
                        Claims(expiresAt = Instant.now().minusSeconds(3600)).toJwt(),
                )
            rejectedClaims.forEach { (name, claims) ->
                it(name) {
                    val token = signed(publisherKey, claims)

                    mockMvcFor(INGEST_ON).postSnapshot("Bearer $token").response.status shouldBe 401
                }
            }

            it(
                "hands a valid snapshot, posted with a valid publisher token, to the appender and answers 202"
            ) {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder)).postSnapshot("Bearer $token")

                result.response.status shouldBe 202
                recorder.posts.size shouldBe 1
            }

            it("refuses a schema-invalid post with 422 and does not hand it to the appender") {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", snapshotText { put("colour", "red") })

                result.response.status shouldBe 422
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 422 to a mandate of the wrong shape with its FIELD_INVALID messages only") {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()

                val result =
                    mockMvcFor(INGEST_AND_MANDATE_VALUES_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", snapshotWithMandateOpenPulls("\"twelve\""))

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe
                    "FIELD_INVALID: snapshot.mandates[0].openPulls must be a whole number " +
                        "of 0 or more, or the word `unknown`."
                recorder.posts.isEmpty() shouldBe true
            }

            it("keeps the posted value out of the 422 body") {
                val token = signed(publisherKey, Claims().toJwt())

                val result =
                    mockMvcFor(INGEST_AND_MANDATE_VALUES_ON, IngestRoute(PostRecorder()))
                        .postSnapshot("Bearer $token", snapshotWithMandateOpenPulls("\"twelve\""))

                result.response.contentAsString shouldNotContain "twelve"
            }

            it("accepts the same mandate with the mandate values flag off, and hands it on") {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", snapshotWithMandateOpenPulls("\"twelve\""))

                result.response.status shouldBe 202
                recorder.posts.size shouldBe 1
            }

            it("refuses a redacted post with 422 and does not hand it to the appender") {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()
                val leaksPath = snapshotText {
                    (get("services").get(0) as ObjectNode).put("name", "/home/agent/plan.md")
                }

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", leaksPath)

                result.response.status shouldBe 422
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers the place and how to fix a post that the stricter text check refuses") {
                val token = signed(publisherKey, Claims().toJwt())
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val body = snapshotText {
                    (get("services").get(0) as ObjectNode).put("name", "read [/invented]")
                }

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(PostRecorder(), check))
                        .postSnapshot("Bearer $token", body)

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe
                    """{"pointers":["/services/0/name"],"fix":"$REWORD_ANSWER"}"""
            }

            it(
                "answers 413 to a body over 64 KiB before it is parsed, and does not hand it to the appender"
            ) {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()
                val oversized = "{" + "a".repeat(64 * 1024)

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", oversized)

                result.response.status shouldBe 413
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 400 to a body that is not JSON, and does not hand it to the appender") {
                val token = signed(publisherKey, Claims().toJwt())
                val recorder = PostRecorder()

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(recorder))
                        .postSnapshot("Bearer $token", "not json")

                result.response.status shouldBe 400
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "answers 503 to a valid post when no records database is configured, and stores nothing"
            ) {
                val token = signed(publisherKey, Claims().toJwt())

                mockMvcFor(INGEST_ON, route = null)
                    .postSnapshot("Bearer $token")
                    .response
                    .status shouldBe 503
            }

            it(
                "answers 503 with the reason of the appender as plain text when the appender cannot store the post"
            ) {
                val token = signed(publisherKey, Claims().toJwt())
                val unavailable =
                    object : RecordAppender {
                        override fun append(post: SnapshotPost) =
                            AppendResult.Unavailable("records are off")
                    }

                val result =
                    mockMvcFor(INGEST_ON, IngestRoute(unavailable)).postSnapshot("Bearer $token")

                result.response.status shouldBe 503
                result.response.contentAsString shouldBe "records are off"
            }

            it("never echoes the token or a claim in a response body or header") {
                val token =
                    signed(publisherKey, Claims(repository = "corekraft/undercurrent").toJwt())
                val refused = mockMvcFor(INGEST_ON).postSnapshot("Bearer $token")
                val accepted =
                    mockMvcFor(INGEST_ON)
                        .postSnapshot("Bearer ${signed(publisherKey, Claims().toJwt())}")

                for (result in listOf(refused, accepted)) {
                    result.response.contentAsString shouldNotContain token
                    result.response.contentAsString shouldNotContain PUBLISHER_REPOSITORY
                    result.response.headerNames.forEach { name ->
                        result.response.getHeader(name).orEmpty() shouldNotContain token
                    }
                }
            }

            it(
                "builds the publisher decoder without fetching the keys, and refuses while they are unreachable"
            ) {
                val unreachable =
                    PublisherCredentialCheck(publisherJwtDecoder("http://127.0.0.1:1/jwks"))
                val token = signed(publisherKey, Claims().toJwt())

                unreachable.accepts("Bearer $token") shouldBe false
            }
        }

        describe("the factory block of POST /api/cockpit/snapshots") {
            val token = signed(publisherKey, Claims().toJwt())

            fun statusOf(
                stateFile: String,
                body: String,
            ): Int = mockMvcFor(stateFile).postSnapshot("Bearer $token", body).response.status

            it(
                "takes a main without run addresses, and refuses one with them, while the factory flag is off"
            ) {
                statusOf(INGEST_ON, withoutRunAddresses()) shouldBe 202
                statusOf(INGEST_ON, WITH_FACTORY) shouldBe 422
            }

            it(
                "takes a main with run addresses, and refuses one without them, while the factory flag is on"
            ) {
                statusOf(INGEST_AND_FACTORY_ON, WITH_FACTORY) shouldBe 202
                statusOf(INGEST_AND_FACTORY_ON, withoutRunAddresses()) shouldBe 422
            }
        }

        describe("POST /api/cockpit/snapshots with the ingest flag off") {
            it("answers 404 to a post even when it carries a valid publisher token") {
                val token = signed(publisherKey, Claims().toJwt())

                mockMvcFor(INGEST_OFF).postSnapshot("Bearer $token").response.status shouldBe 404
            }
        }

        describe("the log output of POST /api/cockpit/snapshots") {
            val good = signed(publisherKey, Claims().toJwt())
            val expired =
                signed(publisherKey, Claims(expiresAt = Instant.now().minusSeconds(3600)).toJwt())
            val wrongClaim =
                signed(publisherKey, Claims(repository = "corekraft/undercurrent").toJwt())

            it(
                "records the server's own log lines for the three requests, so the absence checks mean something"
            ) {
                logLinesFor("Bearer $good", "Bearer $expired", "Bearer $wrongClaim")
                    .isNotEmpty() shouldBe true
            }

            it(
                "never logs a good token, an expired token or a wrong-claim token, nor its payload or claim values"
            ) {
                val lines = logLinesFor("Bearer $good", "Bearer $expired", "Bearer $wrongClaim")
                val secrets =
                    listOf(
                        good,
                        payloadOf(good),
                        expired,
                        payloadOf(expired),
                        wrongClaim,
                        payloadOf(wrongClaim),
                        PUBLISHER_REPOSITORY,
                        "repo:corekraft/kore:ref:refs/heads/main",
                        "corekraft/undercurrent",
                    )

                for (secret in secrets) {
                    for (line in lines) line shouldNotContain secret
                }
            }
        }
    })

class CockpitRouteSignInTest :
    DescribeSpec({
        lateinit var context: ConfigurableApplicationContext

        beforeSpec {
            context =
                startApp(
                    "GOLDEN_PATH_SIGNIN=true",
                    "OIDC_ISSUER_URI=${FakeIssuer.uri}",
                    "OIDC_CLIENT_ID=golden-path",
                    "OIDC_CLIENT_SECRET=test-only-secret-value",
                )
        }
        afterSpec { context.close() }

        describe("with sign-in on") {
            it(
                "keeps every other route behind sign-in, and lets the publisher post reach its route"
            ) {
                context.get("/api/flags").statusCode() shouldBe 302
                context.postWithoutCredential().statusCode() shouldBe 404
            }
        }
    })
