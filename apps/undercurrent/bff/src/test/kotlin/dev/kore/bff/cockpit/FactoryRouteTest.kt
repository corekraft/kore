package dev.kore.bff.cockpit

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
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
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode

private const val FACTORY_ON = """{"undercurrent.cockpit-factory":true}"""
private const val FACTORY_OFF = """{"undercurrent.cockpit-factory":false}"""
private const val LANES_ONLY = """{"undercurrent.cockpit-lanes":true}"""
private const val FACTORY_BODY_PATH = "../schema/fixtures/factory/factory-all-well.json"
private val FACTORY_BODY: String = File(FACTORY_BODY_PATH).readText()

private const val FACTORY_WORKFLOW_OTHER_REF =
    "corekraft/kore/.github/workflows/cockpit-factory-post.yml@refs/heads/feature"

internal fun factoryClaims(): LaneClaims =
    LaneClaims(workflowRef = FACTORY_JOB_WORKFLOW_REF, jobWorkflowRef = FACTORY_JOB_WORKFLOW_REF)

internal fun factoryToken(claims: LaneClaims = factoryClaims()): String =
    signedBy(laneKey, claims.toJwt())

internal fun localFactoryCredential(): FactoryCredential =
    FactoryCredential(
        NimbusJwtDecoder.withPublicKey(laneKey.toRSAPublicKey()).build().apply {
            setJwtValidator(factoryValidator())
        }
    )

private fun factoryText(edit: ObjectNode.() -> Unit = {}): String =
    (JsonMapper.builder().build().readTree(FACTORY_BODY) as ObjectNode).apply(edit).toString()

private class FactoryRecorder(private val answer: AppendResult = AppendResult.Appended) :
    FactoryAppender {
    val posts = mutableListOf<FactoryPost>()

    override fun append(post: FactoryPost): AppendResult {
        posts += post
        return answer
    }
}

private fun factoryMvc(
    stateFile: String,
    route: FactoryRoute? = FactoryRoute(FactoryRecorder(), RateGate()),
): MockMvc =
    MockMvcBuilders.standaloneSetup(
            CockpitFactoryController(localFactoryCredential(), FlagStates { stateFile }, route)
        )
        .build()

private fun MockMvc.postFactory(
    authorization: String?,
    body: String = FACTORY_BODY,
): MvcResult {
    val request = post("/api/cockpit/factory").contentType(MediaType.APPLICATION_JSON).content(body)
    if (authorization != null) request.header(HttpHeaders.AUTHORIZATION, authorization)
    return perform(request).andReturn()
}

private fun ConfigurableApplicationContext.postFactoryWithoutCredential(): HttpResponse<String> {
    val request =
        HttpRequest.newBuilder(URI.create("http://localhost:${port()}/api/cockpit/factory"))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("{}"))
    return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString())
}

private fun <T> withLogLines(
    action: () -> T,
    lines: (List<String>) -> Unit,
) {
    val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    val previousLevel = root.level
    val appender = ListAppender<ILoggingEvent>().apply { start() }
    root.level = Level.DEBUG
    root.addAppender(appender)
    try {
        action()
    } finally {
        root.detachAppender(appender)
        root.level = previousLevel
    }
    lines(
        appender.list.map { event ->
            event.formattedMessage + " " + (event.throwableProxy?.message.orEmpty())
        }
    )
}

class FactoryRouteTest :
    DescribeSpec({
        describe("POST /api/cockpit/factory with the factory flag on") {
            it("refuses a post that carries no token with 401") {
                factoryMvc(FACTORY_ON).postFactory(authorization = null).response.status shouldBe
                    401
            }

            it("refuses a token that another key signed, with 401") {
                val forged = signedBy(strangerKey, factoryClaims().toJwt())

                factoryMvc(FACTORY_ON).postFactory("Bearer $forged").response.status shouldBe 401
            }

            it("refuses a header that is not a bearer token, with 401") {
                factoryMvc(FACTORY_ON)
                    .postFactory("Basic ${factoryToken()}")
                    .response
                    .status shouldBe 401
            }

            val rejected: List<Pair<String, LaneClaims>> =
                listOf(
                    "refuses a token from another issuer with 401" to
                        factoryClaims().copy(issuer = "https://example.com"),
                    "refuses a token whose audience is not undercurrent-cockpit with 401" to
                        factoryClaims().copy(audience = "some-other-audience"),
                    "refuses a token from another repository with 401" to
                        factoryClaims().copy(repository = "corekraft/undercurrent"),
                    "refuses a token whose job_workflow_ref is the snapshot workflow with 401" to
                        factoryClaims()
                            .copy(
                                workflowRef = SNAPSHOT_WORKFLOW,
                                jobWorkflowRef = SNAPSHOT_WORKFLOW,
                            ),
                    "refuses a token whose job_workflow_ref is the factory workflow on another ref with 401" to
                        factoryClaims()
                            .copy(
                                workflowRef = FACTORY_WORKFLOW_OTHER_REF,
                                jobWorkflowRef = FACTORY_WORKFLOW_OTHER_REF,
                            ),
                    "refuses a token whose job_workflow_ref is the lane workflow with 401" to
                        LaneClaims(),
                    "refuses a token with the factory workflow_ref and no job_workflow_ref with 401" to
                        factoryClaims().copy(jobWorkflowRef = null),
                    "refuses an expired token with 401" to
                        factoryClaims().copy(expiresAt = Instant.now().minusSeconds(3600)),
                )
            rejected.forEach { (name, claims) ->
                it(name) {
                    val recorder = FactoryRecorder()

                    val result =
                        factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                            .postFactory("Bearer ${factoryToken(claims)}")

                    result.response.status shouldBe 401
                    recorder.posts.isEmpty() shouldBe true
                }
            }

            it(
                "hands a valid factory record, posted with a valid factory token, to the appender and answers 202"
            ) {
                val recorder = FactoryRecorder()

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                        .postFactory("Bearer ${factoryToken()}")

                result.response.status shouldBe 202
                recorder.posts.size shouldBe 1
                recorder.posts.single().json.get("main").get("state").asString() shouldBe "green"
            }

            it(
                "refuses a schema-invalid post with 422 and the pointer of the field, and stores nothing"
            ) {
                val recorder = FactoryRecorder()

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                        .postFactory(
                            "Bearer ${factoryToken()}",
                            factoryText { put("colour", "red") },
                        )

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":["/colour"]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "refuses a body with a path with 422, names the pointer, and never echoes the value"
            ) {
                val recorder = FactoryRecorder()

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                        .postFactory(
                            "Bearer ${factoryToken()}",
                            factoryText { put("release", "/home/x") },
                        )

                result.response.status shouldBe 422
                result.response.contentAsString shouldBe """{"pointers":["/release"]}"""
                recorder.posts.isEmpty() shouldBe true
            }

            val hostile: List<Pair<String, String>> =
                listOf(
                    "an owner name" to "Jun" + " Jose",
                    "an owner login" to "jun" + "ners",
                    "an email address" to "someone" + "@" + "example.com",
                    "a home path" to "/ho" + "me/agent/plan",
                    "a GitHub token" to listOf("gh", "o_", "0123456789abcdef0123").joinToString(""),
                    "a long token-shaped string" to "a1b2c3d4".repeat(5),
                    "a signed token" to
                        listOf("eyJ", "hbGciOiJSUzI1NiJ9", ".", "abc").joinToString(""),
                )
            val places: List<Triple<String, String, ObjectNode.(String) -> Unit>> =
                listOf(
                    Triple("an owner item", "/owner/0/text") { value ->
                        ((get("owner") as ArrayNode).get(0) as ObjectNode).put("text", value)
                    },
                    Triple("a terminal host", "/totals/terminals/0/host") { value ->
                        (((get("totals") as ObjectNode).get("terminals") as ArrayNode).get(0)
                                as ObjectNode)
                            .put("host", value)
                    },
                )
            places.forEach { (place, pointer, put) ->
                hostile.forEach { (kind, value) ->
                    it(
                        "refuses $kind in $place with 422, names the pointer only, and stores nothing"
                    ) {
                        val recorder = FactoryRecorder()

                        val result =
                            factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                                .postFactory("Bearer ${factoryToken()}", factoryText { put(value) })

                        result.response.status shouldBe 422
                        result.response.contentAsString shouldBe """{"pointers":["$pointer"]}"""
                        result.response.contentAsString shouldNotContain value
                        recorder.posts.isEmpty() shouldBe true
                    }
                }
            }

            it("answers 413 to a body over 16 KiB and stores nothing") {
                val recorder = FactoryRecorder()
                val oversized = "{" + "a".repeat(16 * 1024)

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                        .postFactory("Bearer ${factoryToken()}", oversized)

                result.response.status shouldBe 413
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 400 to a body that is not JSON and stores nothing") {
                val recorder = FactoryRecorder()

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate()))
                        .postFactory("Bearer ${factoryToken()}", "not json")

                result.response.status shouldBe 400
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 429 when the rate limit refuses, and stores nothing") {
                val recorder = FactoryRecorder()
                val gate = RateGate(RateDecision.Refused)

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, gate))
                        .postFactory("Bearer ${factoryToken()}")

                result.response.status shouldBe 429
                recorder.posts.isEmpty() shouldBe true
            }

            it(
                "counts every admitted post in one bucket for the route, and a refused token in none"
            ) {
                val gate = RateGate()
                val mvc = factoryMvc(FACTORY_ON, FactoryRoute(FactoryRecorder(), gate))

                mvc.postFactory("Bearer ${factoryToken()}")
                mvc.postFactory("Bearer ${factoryToken()}")
                mvc.postFactory(authorization = null)

                gate.buckets shouldBe listOf(FACTORY_RATE_BUCKET, FACTORY_RATE_BUCKET)
            }

            it("answers 503 when the rate limit cannot reach the database") {
                val recorder = FactoryRecorder()

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(recorder, RateGate(fails = true)))
                        .postFactory("Bearer ${factoryToken()}")

                result.response.status shouldBe 503
                recorder.posts.isEmpty() shouldBe true
            }

            it("answers 503 when no records database is configured") {
                factoryMvc(FACTORY_ON, route = null)
                    .postFactory("Bearer ${factoryToken()}")
                    .response
                    .status shouldBe 503
            }

            it(
                "answers 503 with the reason of the appender as plain text when it cannot store the post"
            ) {
                val unavailable = FactoryRecorder(AppendResult.Unavailable("records are off"))

                val result =
                    factoryMvc(FACTORY_ON, FactoryRoute(unavailable, RateGate()))
                        .postFactory("Bearer ${factoryToken()}")

                result.response.status shouldBe 503
                result.response.contentAsString shouldBe "records are off"
            }

            it("never echoes the token or a claim in a response body or header") {
                val token =
                    factoryToken(factoryClaims().copy(repository = "corekraft/undercurrent"))
                val refused = factoryMvc(FACTORY_ON).postFactory("Bearer $token")
                val accepted = factoryMvc(FACTORY_ON).postFactory("Bearer ${factoryToken()}")
                val leaked =
                    factoryMvc(FACTORY_ON)
                        .postFactory(
                            "Bearer ${factoryToken()}",
                            factoryText { put("release", "/home/x") },
                        )

                for (result in listOf(refused, accepted, leaked)) {
                    result.response.contentAsString shouldNotContain token
                    result.response.contentAsString shouldNotContain PUBLISHER_REPOSITORY
                    result.response.contentAsString shouldNotContain FACTORY_JOB_WORKFLOW_REF
                    result.response.headerNames.forEach { name ->
                        result.response.getHeader(name).orEmpty() shouldNotContain token
                    }
                }
            }
        }

        describe("POST /api/cockpit/factory with the factory flag off") {
            it("answers 404 even when the post carries a valid factory token") {
                factoryMvc(FACTORY_OFF)
                    .postFactory("Bearer ${factoryToken()}")
                    .response
                    .status shouldBe 404
            }

            it("answers 404 with only the lanes flag on, even with a valid token") {
                factoryMvc(LANES_ONLY)
                    .postFactory("Bearer ${factoryToken()}")
                    .response
                    .status shouldBe 404
            }

            it("answers 404 when the flag is absent from the state file") {
                factoryMvc("{}").postFactory("Bearer ${factoryToken()}").response.status shouldBe
                    404
            }
        }

        describe("the log output of POST /api/cockpit/factory") {
            val good = factoryToken()
            val expired =
                factoryToken(factoryClaims().copy(expiresAt = Instant.now().minusSeconds(3600)))
            val wrongClaim =
                factoryToken(factoryClaims().copy(repository = "corekraft/undercurrent"))

            it(
                "records the server's own log lines for the requests, so the absence checks mean something"
            ) {
                withLogLines({
                    val mvc = factoryMvc(FACTORY_ON)
                    listOf(good, expired, wrongClaim).forEach { mvc.postFactory("Bearer $it") }
                }) {
                    it.isNotEmpty() shouldBe true
                }
            }

            it("never logs a token, its payload, a claim value or the body") {
                val secrets =
                    listOf(
                        good,
                        payloadOfToken(good),
                        expired,
                        payloadOfToken(expired),
                        wrongClaim,
                        payloadOfToken(wrongClaim),
                        PUBLISHER_REPOSITORY,
                        FACTORY_JOB_WORKFLOW_REF,
                        "repo:corekraft/kore:ref:refs/heads/main",
                        "corekraft/undercurrent",
                        "Approve the spend for the second sandbox node",
                        "27183645912",
                    )

                withLogLines({
                    val mvc = factoryMvc(FACTORY_ON)
                    listOf(good, expired, wrongClaim).forEach { mvc.postFactory("Bearer $it") }
                }) { lines ->
                    for (secret in secrets) for (line in lines) line shouldNotContain secret
                }
            }

            it("never logs the value of a field that redaction refuses") {
                withLogLines({
                    factoryMvc(FACTORY_ON)
                        .postFactory(
                            "Bearer $good",
                            factoryText { put("release", "/home/x") },
                        )
                }) { lines ->
                    lines.forEach { it shouldNotContain "/home/x" }
                }
            }
        }

        describe("FactoryRoute and the stricter text check") {
            it("gives only the place of an unknown field, with the flag on") {
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val route = FactoryRoute(FactoryRecorder(), RateGate(), check)
                val text = factoryText { put("colour", "red") }
                val record = JsonMapper.builder().build().readTree(text)

                route.post(record) shouldBe IngestResult.Invalid(listOf("/<unknown-field>"))
            }

            it(
                "refuses an over-long release by its length before the text rules run, with the flag on and off"
            ) {
                val reported = mutableListOf<String>()
                val recorder = FactoryRecorder()
                val long = "read /invented " + "x".repeat(70)
                val body =
                    JsonMapper.builder().build().readTree(factoryText { put("release", long) })

                FactoryRoute(recorder, RateGate(), CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) }))
                    .post(body) shouldBe IngestResult.Invalid(listOf("/release"))
                FactoryRoute(
                        recorder,
                        RateGate(),
                        CockpitTextCheck({ emptySet() }) { reported += it },
                    )
                    .post(body) shouldBe IngestResult.Invalid(listOf("/release"))

                reported.size shouldBe 0
                recorder.posts.size shouldBe 0
            }

            val body =
                JsonMapper.builder()
                    .build()
                    .readTree(factoryText { put("release", "read [/invented]") })

            it("stores the record and reports the field, with the flag off") {
                val recorder = FactoryRecorder()
                val lines = mutableListOf<String>()
                val check = CockpitTextCheck({ emptySet() }) { lines += it }

                FactoryRoute(recorder, RateGate(), check).post(body) shouldBe IngestResult.Appended

                recorder.posts.size shouldBe 1
                lines.single() shouldEndWith
                    "factory record, field release, rule path-start, count 1."
            }

            it("refuses the record and answers how to fix it, with the flag on") {
                val recorder = FactoryRecorder()
                val check = CockpitTextCheck({ setOf(TEXT_CHECK_FLAG) })
                val route = FactoryRoute(recorder, RateGate(), check)

                route.post(body) shouldBe IngestResult.Redacted(listOf("/release"), REWORD_ANSWER)
                val answer =
                    factoryMvc(FACTORY_ON, route)
                        .postFactory("Bearer ${factoryToken()}", body.toString())

                answer.response.contentAsString shouldBe
                    """{"pointers":["/release"],"fix":"$REWORD_ANSWER"}"""
                recorder.posts.size shouldBe 0
            }
        }
    })

class FactoryRouteSignInTest :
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
            it("keeps the other routes behind sign-in, and lets the factory post reach its route") {
                context.get("/api/flags").statusCode() shouldBe 302
                context.postFactoryWithoutCredential().statusCode() shouldBe 404
            }
        }
    })
