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
import io.kotest.matchers.string.shouldEndWith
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

internal val laneKey: RSAKey = RSAKeyGenerator(2048).keyID("lane-test").generate()
internal val strangerKey: RSAKey = RSAKeyGenerator(2048).keyID("stranger-test").generate()
private const val LANES_ON = """{"undercurrent.cockpit-lanes":true}"""
private const val FACTORY_ONLY = """{"undercurrent.cockpit-factory":true}"""
private const val LANES_OFF = """{"undercurrent.cockpit-lanes":false}"""
internal const val LANE_WORKFLOW_OTHER_REF =
    "corekraft/kore/.github/workflows/cockpit-lane-post.yml@refs/heads/feature"
internal const val SNAPSHOT_WORKFLOW =
    "corekraft/kore/.github/workflows/cockpit-publish.yml@refs/heads/main"
private const val LANE_BODY_PATH = "../schema/fixtures/lanes/lane-agent-runtime.json"

internal data class LaneClaims(
    val issuer: String = PUBLISHER_ISSUER,
    val audience: String = PUBLISHER_AUDIENCE,
    val repository: String = PUBLISHER_REPOSITORY,
    val workflowRef: String = LANE_JOB_WORKFLOW_REF,
    val jobWorkflowRef: String? = LANE_JOB_WORKFLOW_REF,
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
            .claim("ref", PUBLISHER_REF)
            .claim("workflow_ref", workflowRef)
            .apply { jobWorkflowRef?.let { claim("job_workflow_ref", it) } }
            .build()
}

internal fun signedBy(
    key: RSAKey,
    claims: JWTClaimsSet,
): String {
    val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
    return SignedJWT(header, claims).apply { sign(RSASSASigner(key)) }.serialize()
}

internal fun laneToken(claims: LaneClaims = LaneClaims()): String =
    signedBy(laneKey, claims.toJwt())

internal fun localLaneCheck(): LaneCredentialCheck =
    LaneCredentialCheck(
        NimbusJwtDecoder.withPublicKey(laneKey.toRSAPublicKey()).build().apply {
            setJwtValidator(laneValidator())
        }
    )

private val LANE_BODY: String = File(LANE_BODY_PATH).readText()

private fun laneText(edit: ObjectNode.() -> Unit = {}): String =
    (JsonMapper.builder().build().readTree(LANE_BODY) as ObjectNode).apply(edit).toString()

private fun largeLaneText(): String = laneText {
    val pulls = putArray("pulls")
    repeat(10) { i ->
        pulls.addObject().apply {
            put("title", "x".repeat(80))
            put("url", "https://github.com/corekraft/kore/pull/${8000 + i}")
            put("checks", "passing")
            put("waitingOn", "owner-main")
        }
    }
    val bench = putArray("bench")
    repeat(20) {
        bench.addObject().apply {
            put("row", "x".repeat(80))
            put("writers", 1)
            put("startMs", 1000)
            put("memoryMb", 100)
            put("outcome", "x".repeat(80))
        }
    }
}

private class LaneRecorder(private val answer: AppendResult = AppendResult.Appended) :
    LaneAppender {
    val posts = mutableListOf<LanePost>()

    override fun append(post: LanePost): AppendResult {
        posts += post
        return answer
    }
}

internal class RateGate(
    private val decision: RateDecision = RateDecision.Admitted,
    private val fails: Boolean = false,
) : (String) -> RateDecision {
    val buckets = mutableListOf<String>()

    override fun invoke(bucket: String): RateDecision {
        buckets += bucket
        check(!fails) { "database down" }
        return decision
    }
}

private fun laneMvc(
    stateFile: String,
    route: LaneRoute? = LaneRoute(LaneRecorder(), RateGate()),
): MockMvc =
    MockMvcBuilders.standaloneSetup(
            CockpitLaneController(localLaneCheck(), FlagStates { stateFile }, route)
        )
        .build()

private fun MockMvc.postLane(
    authorization: String?,
    body: String = LANE_BODY,
): MvcResult {
    val request = post("/api/cockpit/lanes").contentType(MediaType.APPLICATION_JSON).content(body)
    if (authorization != null) request.header(HttpHeaders.AUTHORIZATION, authorization)
    return perform(request).andReturn()
}

private fun laneLogLines(vararg authorizations: String): List<String> {
    val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    val previousLevel = root.level
    val appender = ListAppender<ILoggingEvent>().apply { start() }
    root.level = Level.DEBUG
    root.addAppender(appender)
    try {
        val mvc = laneMvc(LANES_ON)
        authorizations.forEach { mvc.postLane(it) }
    } finally {
        root.detachAppender(appender)
        root.level = previousLevel
    }
    return appender.list.map { event ->
        event.formattedMessage + " " + (event.throwableProxy?.message.orEmpty())
    }
}

internal fun payloadOfToken(token: String): String = token.split(".")[1]

private fun ConfigurableApplicationContext.postLaneWithoutCredential(): HttpResponse<String> {
    val request =
        HttpRequest.newBuilder(URI.create("http://localhost:${port()}/api/cockpit/lanes"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("{}"))
    return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString())
}

class LaneRouteTest :
    DescribeSpec({
        describe("POST /api/cockpit/lanes with the lanes flag on") {
            it("refuses a post that carries no token with 401") {
                laneMvc(LANES_ON).postLane(authorization = null).response.status shouldBe 401
            }

            it("refuses a token that another key signed, with 401") {
                val forged = signedBy(strangerKey, LaneClaims().toJwt())

                laneMvc(LANES_ON).postLane("Bearer $forged").response.status shouldBe 401
            }

            it("refuses a token of the factory workflow with 401") {
                laneMvc(LANES_ON).postLane("Bearer ${factoryToken()}").response.status shouldBe 401
            }

            it("refuses a header that is not a bearer token, with 401") {
                laneMvc(LANES_ON).postLane("Basic ${laneToken()}").response.status shouldBe 401
            }

            val rejected: List<Pair<String, LaneClaims>> =
                listOf(
                    "refuses a token from another issuer with 401" to
                        LaneClaims(issuer = "https://example.com"),
                    "refuses a token whose audience is not undercurrent-cockpit with 401" to
                        LaneClaims(audience = "some-other-audience"),
                    "refuses a token from another repository with 401" to
                        LaneClaims(repository = "corekraft/undercurrent"),
                    "refuses a token whose job_workflow_ref is the snapshot workflow with 401" to
                        LaneClaims(
                            workflowRef = SNAPSHOT_WORKFLOW,
                            jobWorkflowRef = SNAPSHOT_WORKFLOW,
                        ),
                    "refuses a token whose job_workflow_ref is the lane workflow on another ref with 401" to
                        LaneClaims(
                            workflowRef = LANE_WORKFLOW_OTHER_REF,
                            jobWorkflowRef = LANE_WORKFLOW_OTHER_REF,
                        ),
                    "refuses a token with the lane workflow_ref and no job_workflow_ref with 401" to
                        LaneClaims(jobWorkflowRef = null),
                    "refuses a token with the lane workflow_ref and the snapshot job_workflow_ref with 401" to
                        LaneClaims(jobWorkflowRef = SNAPSHOT_WORKFLOW),
                    "refuses an expired token with 401" to
                        LaneClaims(expiresAt = Instant.now().minusSeconds(3600)),
                )
            rejected.forEach { (name, claims) ->
                it(name) {
                    val recorder = LaneRecorder()

                    val result =
                        laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                            .postLane("Bearer ${laneToken(claims)}")

                    result.response.status shouldBe 401
                    recorder.posts.isEmpty() shouldBe true
                }
            }

            it(
                "accepts a token that carries the lane job_workflow_ref, whatever workflow_ref says"
            ) {
                val token =
                    laneToken(LaneClaims(workflowRef = "corekraft/kore/.github/workflows/x.yml@r"))

                laneMvc(LANES_ON).postLane("Bearer $token").response.status shouldBe 202
            }

            it(
                "hands a valid lane record, posted with a valid lane token, to the appender and answers 202"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                        .postLane("Bearer ${laneToken()}")

                result.response.status shouldBe 202
                recorder.posts.size shouldBe 1
                recorder.posts.single().json.get("name").asString() shouldBe "agent-runtime"
            }

            it(
                "refuses a schema-invalid post with 422 and the pointer of the field, and stores nothing"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                        .postLane("Bearer ${laneToken()}", laneText { put("colour", "red") })

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":["/colour"]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "refuses a body with a path with 422, names the pointer, and never echoes the value"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                        .postLane("Bearer ${laneToken()}", laneText { put("now", "/home/x") })

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":["/now"]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "refuses a lane name that is not one of the five with 422 and stores nothing when the limits flag is on"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { true }),
                        )
                        .postLane("Bearer ${laneToken()}", laneText { put("name", "sixth") })

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe
                    """{"pointers":["/name"],"fix":"Send one of these lane names: undercurrent, agent-runtime, lanes, identity, secrets."}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it("accepts a lane name that is not one of the five when the limits flag is off") {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { false }),
                        )
                        .postLane("Bearer ${laneToken()}", laneText { put("name", "sixth") })

                result.response.status shouldBe 202
                result.response.contentAsString shouldBe ""
                recorder.posts.size shouldBe 1
            }

            it("accepts a post under each of the five lane names when the limits flag is on") {
                for (name in
                    listOf("undercurrent", "agent-runtime", "lanes", "identity", "secrets")) {
                    val recorder = LaneRecorder()

                    val result =
                        laneMvc(
                                LANES_ON,
                                LaneRoute(recorder, RateGate(), limitsOn = { true }),
                            )
                            .postLane("Bearer ${laneToken()}", laneText { put("name", name) })

                    result.response.status shouldBe 202
                    recorder.posts.size shouldBe 1
                }
            }

            it(
                "refuses a record over 6144 bytes with the empty pointer and stores nothing when the limits flag is on"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { true }),
                        )
                        .postLane("Bearer ${laneToken()}", largeLaneText())

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe
                    """{"pointers":[""],"fix":"Make the record smaller: it may hold at most 6144 bytes as JSON in UTF-8."}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it("refuses a record that is not an object with the empty pointer and no size text") {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { true }),
                        )
                        .postLane("Bearer ${laneToken()}", "[]")

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":[""]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it("accepts a record over 6144 bytes and under 16 KiB when the limits flag is off") {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { false }),
                        )
                        .postLane("Bearer ${laneToken()}", largeLaneText())

                result.response.status shouldBe 202
                result.response.contentAsString shouldBe ""
                recorder.posts.size shouldBe 1
            }

            it(
                "answers the old pointer-only body for a schema-invalid record when the limits flag is off"
            ) {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(
                            LANES_ON,
                            LaneRoute(recorder, RateGate(), limitsOn = { false }),
                        )
                        .postLane("Bearer ${laneToken()}", laneText { put("colour", "red") })

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":["/colour"]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 413 to a body over 16 KiB and stores nothing") {
                val recorder = LaneRecorder()
                val oversized = "{" + "a".repeat(16 * 1024)

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                        .postLane("Bearer ${laneToken()}", oversized)

                result.response.status shouldBe 413
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 400 to a body that is not JSON and stores nothing") {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate()))
                        .postLane("Bearer ${laneToken()}", "not json")

                result.response.status shouldBe 400
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 429 when the rate limit refuses, and stores nothing") {
                val recorder = LaneRecorder()
                val gate = RateGate(RateDecision.Refused)

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, gate)).postLane("Bearer ${laneToken()}")

                result.response.status shouldBe 429
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "counts every admitted post in one bucket for the route, and a refused token in none"
            ) {
                val gate = RateGate()
                val mvc = laneMvc(LANES_ON, LaneRoute(LaneRecorder(), gate))

                mvc.postLane("Bearer ${laneToken()}")
                mvc.postLane("Bearer ${laneToken()}")
                mvc.postLane(authorization = null)

                gate.buckets shouldBe listOf(LANE_RATE_BUCKET, LANE_RATE_BUCKET)
            }

            it("answers 503 when the rate limit cannot reach the database") {
                val recorder = LaneRecorder()

                val result =
                    laneMvc(LANES_ON, LaneRoute(recorder, RateGate(fails = true)))
                        .postLane("Bearer ${laneToken()}")

                result.response.status shouldBe 503
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 503 when no records database is configured") {
                laneMvc(LANES_ON, route = null)
                    .postLane("Bearer ${laneToken()}")
                    .response
                    .status shouldBe 503
            }

            it(
                "answers 503 with the reason of the appender as plain text when it cannot store the post"
            ) {
                val unavailable = LaneRecorder(AppendResult.Unavailable("records are off"))

                val result =
                    laneMvc(LANES_ON, LaneRoute(unavailable, RateGate()))
                        .postLane("Bearer ${laneToken()}")

                result.response.status shouldBe 503
                result.response.contentAsString shouldBe "records are off"
            }

            it("never echoes the token or a claim in a response body or header") {
                val token = laneToken(LaneClaims(repository = "corekraft/undercurrent"))
                val refused = laneMvc(LANES_ON).postLane("Bearer $token")
                val accepted = laneMvc(LANES_ON).postLane("Bearer ${laneToken()}")
                val leaked =
                    laneMvc(LANES_ON)
                        .postLane("Bearer ${laneToken()}", laneText { put("now", "/home/x") })

                for (result in listOf(refused, accepted, leaked)) {
                    result.response.contentAsString shouldNotContain token
                    result.response.contentAsString shouldNotContain PUBLISHER_REPOSITORY
                    result.response.contentAsString shouldNotContain LANE_JOB_WORKFLOW_REF
                    result.response.headerNames.forEach { name ->
                        result.response.getHeader(name).orEmpty() shouldNotContain token
                    }
                }
            }

            it(
                "builds the lane decoder without fetching the keys, and refuses while they are unreachable"
            ) {
                val unreachable = LaneCredentialCheck(laneJwtDecoder("http://127.0.0.1:1/jwks"))

                unreachable.accepts("Bearer ${laneToken()}") shouldBe false
            }
        }

        describe("POST /api/cockpit/lanes with the lanes flag off") {
            it("answers 404 even when the post carries a valid lane token") {
                laneMvc(LANES_OFF).postLane("Bearer ${laneToken()}").response.status shouldBe 404
            }

            it("answers 404 with only the factory flag on, even with a valid token") {
                laneMvc(FACTORY_ONLY).postLane("Bearer ${laneToken()}").response.status shouldBe 404
            }
        }

        describe("a token of one workflow on the route of the other") {
            it("is refused by the snapshot route when it is a lane-workflow token") {
                val snapshotCheck =
                    PublisherCredentialCheck(
                        NimbusJwtDecoder.withPublicKey(laneKey.toRSAPublicKey()).build().apply {
                            setJwtValidator(publisherValidator())
                        }
                    )

                snapshotCheck.accepts("Bearer ${laneToken()}") shouldBe false
            }
        }

        describe("the log output of POST /api/cockpit/lanes") {
            val good = laneToken()
            val expired = laneToken(LaneClaims(expiresAt = Instant.now().minusSeconds(3600)))
            val wrongClaim = laneToken(LaneClaims(repository = "corekraft/undercurrent"))

            it(
                "records the server's own log lines for the three requests, so the absence checks mean something"
            ) {
                laneLogLines("Bearer $good", "Bearer $expired", "Bearer $wrongClaim")
                    .isNotEmpty() shouldBe true
            }

            it("never logs a token, its payload or a claim value") {
                val lines = laneLogLines("Bearer $good", "Bearer $expired", "Bearer $wrongClaim")
                val secrets =
                    listOf(
                        good,
                        payloadOfToken(good),
                        expired,
                        payloadOfToken(expired),
                        wrongClaim,
                        payloadOfToken(wrongClaim),
                        PUBLISHER_REPOSITORY,
                        LANE_JOB_WORKFLOW_REF,
                        "repo:corekraft/kore:ref:refs/heads/main",
                        "corekraft/undercurrent",
                    )

                for (secret in secrets) {
                    for (line in lines) line shouldNotContain secret
                }
            }

            it("never logs the value of a field that redaction refuses") {
                val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
                val appender = ListAppender<ILoggingEvent>().apply { start() }
                root.addAppender(appender)
                try {
                    laneMvc(LANES_ON).postLane("Bearer $good", laneText { put("now", "/home/x") })
                } finally {
                    root.detachAppender(appender)
                }

                appender.list.forEach { it.formattedMessage shouldNotContain "/home/x" }
            }
        }

        describe("LaneRoute and the stricter text check") {
            it("gives only the place of an unknown field, with the flag on") {
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val route = LaneRoute(LaneRecorder(), RateGate(), check)
                val text = laneText { put("colour", "red") }
                val record = JsonMapper.builder().build().readTree(text)

                route.post(record) shouldBe IngestResult.Invalid(listOf("/<unknown-field>"))
            }

            it(
                "refuses an over-long now by its length before the text rules run, with the flag on and off"
            ) {
                val reported = mutableListOf<String>()
                val recorder = LaneRecorder()
                val long = "read /invented " + "x".repeat(70)
                val body = JsonMapper.builder().build().readTree(laneText { put("now", long) })

                LaneRoute(recorder, RateGate(), CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) }))
                    .post(body) shouldBe IngestResult.Invalid(listOf("/now"))
                LaneRoute(recorder, RateGate(), CockpitTextCheck({ emptySet() }) { reported += it })
                    .post(body) shouldBe IngestResult.Invalid(listOf("/now"))

                reported.size shouldBe 0
                recorder.posts.size shouldBe 0
            }

            val body =
                JsonMapper.builder().build().readTree(laneText { put("now", "read [/invented]") })

            it("stores the record and reports the lane and the field, with the flag off") {
                val recorder = LaneRecorder()
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }

                LaneRoute(recorder, RateGate(), check).post(body) shouldBe IngestResult.Appended

                recorder.posts.size shouldBe 1
                lines.single() shouldEndWith
                    "lane agent-runtime, field now, rule path-start, count 1."
            }

            it("refuses the record and answers how to fix it, with the flag on") {
                val recorder = LaneRecorder()
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val route = LaneRoute(recorder, RateGate(), check)

                route.post(body) shouldBe IngestResult.Redacted(listOf("/now"), REWORD_ANSWER)
                val answer =
                    laneMvc(LANES_ON, route).postLane("Bearer ${laneToken()}", body.toString())

                answer.response.contentAsString shouldBe
                    """{"pointers":["/now"],"fix":"$REWORD_ANSWER"}"""
                recorder.posts.size shouldBe 0
            }
        }
    })

class LaneRouteSignInTest :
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
            it("keeps the other routes behind sign-in, and lets the lane post reach its route") {
                context.get("/api/flags").statusCode() shouldBe 302
                context.postLaneWithoutCredential().statusCode() shouldBe 404
            }
        }
    })
