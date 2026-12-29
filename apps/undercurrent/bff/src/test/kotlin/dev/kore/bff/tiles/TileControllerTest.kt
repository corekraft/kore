package dev.kore.bff.tiles

import dev.kore.bff.signin.SigninSettings
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import java.security.Principal
import java.util.UUID
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders

private const val RED_TILE = """{"x":1,"y":2,"color":"#ff0000"}"""
private val RED = Tile(x = 1, y = 2, color = "#ff0000")
private val PROBE = Tile(x = -1, y = -1, color = "#ff0000")

private fun cellBody(
    x: Int,
    y: Int,
): String = """{"x":$x,"y":$y,"color":"#ff0000"}"""

private val SIGNIN_ON = mockk<SigninSettings.Enabled>()

private val PROBER_AUTHORIZATION = "Bearer ${UUID.randomUUID()}"

private fun storeAnswering(seq: Long): TileStore = mockk { every { append(any()) } returns seq }

private fun limitAnswering(admits: Boolean): ProbeWriteLimit = mockk {
    every { admit() } returns admits
}

private fun proberAnswering(passes: Boolean): ProberCredentialCheck = mockk {
    every { accepts(PROBER_AUTHORIZATION) } returns passes
}

private fun snapshotAnswering(board: TileBoard): TileSnapshot = mockk {
    every { read() } returns board
}

private fun signinTestAnswering(refusal: String? = null): SigninTestWrites = mockk {
    every { refusalText(any()) } returns refusal
}

private fun mockMvcFor(
    store: TileStore,
    signin: SigninSettings = SigninSettings.Disabled,
    prober: ProberCredentialCheck = mockk(),
    probeLimit: ProbeWriteLimit = mockk(),
    signinTest: SigninTestWrites = signinTestAnswering(),
): MockMvc {
    val controller = TileController(store, mockk(), signin, prober, probeLimit, signinTest)
    return MockMvcBuilders.standaloneSetup(controller).build()
}

private fun mockMvcReading(
    store: TileStore,
    snapshot: TileSnapshot,
    signin: SigninSettings = SigninSettings.Disabled,
): MockMvc {
    val controller =
        TileController(store, snapshot, signin, mockk(), mockk(), signinTestAnswering())
    return MockMvcBuilders.standaloneSetup(controller).build()
}

private fun MockMvc.writeTile(
    body: String,
    writer: Principal? = null,
    writeHeader: String? = null,
    contentType: MediaType = MediaType.APPLICATION_JSON,
    authorization: String? = null,
): MockHttpServletResponse {
    val request = post("/api/tiles").contentType(contentType).content(body)
    if (writer != null) request.principal(writer)
    if (writeHeader != null) request.header("X-Undercurrent-Write", writeHeader)
    if (authorization != null) request.header(HttpHeaders.AUTHORIZATION, authorization)
    return perform(request).andReturn().response
}

private fun warmUpTheRoutes() {
    val store = storeAnswering(1L)
    val snapshot = snapshotAnswering(TileBoard(0L, emptyList()))
    val routes = mockMvcReading(store, snapshot, SIGNIN_ON)
    routes.writeTile(RED_TILE, writer = Principal { "warm-up" }, writeHeader = "1")
    routes.writeTile("{")
    routes.perform(get("/api/tiles"))
    verify { store.append(any()) }
}

class TileControllerTest :
    DescribeSpec({
        beforeSpec { warmUpTheRoutes() }

        describe("the tile write route") {
            it("answers 201 with the seq of the stored tile event when the tile is valid") {
                val response = mockMvcFor(storeAnswering(7L)).writeTile(RED_TILE)

                response.status shouldBe 201
                response.contentAsString shouldBe """{"seq":7}"""
            }

            it("gives the valid tile to the store once") {
                val store = storeAnswering(1L)

                mockMvcFor(store).writeTile(RED_TILE)

                verify(exactly = 1) { store.append(RED) }
            }

            it("stores a signed-out probe write that the probe limit admits") {
                val store = storeAnswering(1L)
                val limit = limitAnswering(true)

                val response = mockMvcFor(store, probeLimit = limit).writeTile(cellBody(-1, -1))

                response.status shouldBe 201
                verify(exactly = 1) { limit.admit() }
                verify(exactly = 1) { store.append(PROBE) }
            }

            it("answers 429 with Retry-After to a signed-out probe write past the limit") {
                val store = mockk<TileStore>()
                val limit = limitAnswering(false)

                val refused = mockMvcFor(store, probeLimit = limit).writeTile(cellBody(-1, -1))

                refused.status shouldBe 429
                refused.getHeader("Retry-After") shouldBe "60"
                refused.contentAsString shouldContain "limited per minute"
                verify(exactly = 1) { limit.admit() }
                verify(exactly = 0) { store.append(any()) }
            }

            it("leaves a signed-in probe write unlimited when the limit would refuse it") {
                val store = storeAnswering(1L)
                val limit = limitAnswering(false)

                val response =
                    mockMvcFor(store, SIGNIN_ON, probeLimit = limit)
                        .writeTile(
                            cellBody(-1, -1),
                            writer = Principal { "signed-in-writer" },
                            writeHeader = "1",
                        )

                response.status shouldBe 201
                verify(exactly = 0) { limit.admit() }
                verify(exactly = 1) { store.append(PROBE) }
            }

            it("leaves a signed-out board cell unlimited when the limit would refuse it") {
                val store = storeAnswering(1L)
                val limit = limitAnswering(false)

                val response = mockMvcFor(store, probeLimit = limit).writeTile(RED_TILE)

                response.status shouldBe 201
                verify(exactly = 0) { limit.admit() }
                verify(exactly = 1) { store.append(RED) }
            }

            it("answers 400 naming the color field and stores nothing when color is missing") {
                val store = mockk<TileStore>()

                val response = mockMvcFor(store).writeTile("""{"x":1,"y":2}""")

                response.status shouldBe 400
                response.contentAsString shouldContain "color is required"
                verify(exactly = 0) { store.append(any()) }
            }

            listOf(0 to 0, 15 to 15, -1 to -1).forEach { (x, y) ->
                it("answers 201 when the cell is ($x,$y), on the board or the probe cell") {
                    val store = storeAnswering(4L)
                    val routes = mockMvcFor(store, probeLimit = limitAnswering(true))

                    val response = routes.writeTile(cellBody(x, y))

                    response.status shouldBe 201
                    verify(exactly = 1) { store.append(Tile(x, y, "#ff0000")) }
                }
            }

            listOf(16 to 0, 0 to 16, -1 to 0, 0 to -1, -2 to -2).forEach { (x, y) ->
                it("answers 400 and stores nothing when the cell is ($x,$y), off the board") {
                    val store = mockk<TileStore>()

                    val response = mockMvcFor(store).writeTile(cellBody(x, y))

                    response.status shouldBe 400
                    response.contentAsString shouldContain "x and y must be 0 to 15, or both -1"
                    verify(exactly = 0) { store.append(any()) }
                }
            }

            it("answers 400 and makes no store call to a signed-in write whose body is {}") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON)
                        .writeTile("{}", writer = Principal { "probe-subject" }, writeHeader = "1")

                response.status shouldBe 400
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 400 naming the x field when x is not a whole number") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store).writeTile("""{"x":"one","y":2,"color":"#ff0000"}""")

                response.status shouldBe 400
                response.contentAsString shouldContain "x must be a whole number"
                verify(exactly = 0) { store.append(any()) }
            }

            listOf("#1f6feb", "#1F6FEB").forEach { colour ->
                it("answers 201 and stores the colour as sent when the colour is $colour") {
                    val store = storeAnswering(2L)

                    val response =
                        mockMvcFor(store).writeTile("""{"x":1,"y":2,"color":"$colour"}""")

                    response.status shouldBe 201
                    verify(exactly = 1) { store.append(Tile(1, 2, colour)) }
                }
            }

            listOf("red", "#fff", "#12345g", "#1234567", "").forEach { colour ->
                it(
                    "answers 400 naming the color field and stores nothing when the colour is \"$colour\""
                ) {
                    val store = mockk<TileStore>()

                    val response =
                        mockMvcFor(store).writeTile("""{"x":1,"y":2,"color":"$colour"}""")

                    response.status shouldBe 400
                    response.contentAsString shouldContain
                        "color must be # and 6 hexadecimal digits"
                    verify(exactly = 0) { store.append(any()) }
                }
            }

            it("answers 400 naming the color field and stores nothing when color is a number") {
                val store = mockk<TileStore>()

                val response = mockMvcFor(store).writeTile("""{"x":1,"y":2,"color":5}""")

                response.status shouldBe 400
                response.contentAsString shouldContain "color must be # and 6 hexadecimal digits"
                verify(exactly = 0) { store.append(any()) }
            }
        }

        describe("the tile write route with sign-in on") {
            val someone = Principal { "probe-subject" }

            it("answers 401 with no body and stores nothing when no user is signed in") {
                val store = mockk<TileStore>()

                val response = mockMvcFor(store, SIGNIN_ON).writeTile(RED_TILE)

                response.status shouldBe 401
                response.contentAsString shouldBe ""
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 403 and stores nothing when a signed-in user sends no write header") {
                val store = mockk<TileStore>()

                val response = mockMvcFor(store, SIGNIN_ON).writeTile(RED_TILE, writer = someone)

                response.status shouldBe 403
                verify(exactly = 0) { store.append(any()) }
            }

            it("stores the tile of a signed-in user who sends the write header") {
                val store = storeAnswering(3L)

                val response =
                    mockMvcFor(store, SIGNIN_ON)
                        .writeTile(RED_TILE, writer = someone, writeHeader = "1")

                response.status shouldBe 201
                verify(exactly = 1) { store.append(RED) }
            }

            it("answers 400 and stores nothing when a body with x twice keeps an off-board cell") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON)
                        .writeTile("""{"x":-1,"y":-1,"color":"#ff0000","x":1}""")

                response.status shouldBe 400
                response.contentAsString shouldContain "x and y must be 0 to 15, or both -1"
                verify(exactly = 0) { store.append(any()) }
            }
        }

        describe("a tile write whose body cannot be read") {
            val someone = Principal { "probe-subject" }
            val unreadable =
                listOf(
                    Triple("{", MediaType.APPLICATION_JSON, 400),
                    Triple(RED_TILE, MediaType.TEXT_PLAIN, 415),
                )

            unreadable.forEach { (body, contentType, springStatus) ->
                it("answers 400 naming the body for $contentType with sign-in on and no user") {
                    val store = mockk<TileStore>()

                    val response =
                        mockMvcFor(store, SIGNIN_ON).writeTile(body, contentType = contentType)

                    response.status shouldBe 400
                    response.contentAsString shouldBe
                        """{"error":"the body must be a tile as a JSON object"}"""
                    verify(exactly = 0) { store.append(any()) }
                }

                it("leaves Spring's $springStatus for $contentType with sign-in off") {
                    val store = mockk<TileStore>()

                    val response = mockMvcFor(store).writeTile(body, contentType = contentType)

                    response.status shouldBe springStatus
                    response.contentAsString shouldBe ""
                    verify(exactly = 0) { store.append(any()) }
                }

                it("leaves Spring's $springStatus for $contentType from a user with the header") {
                    val store = mockk<TileStore>()

                    val response =
                        mockMvcFor(store, SIGNIN_ON)
                            .writeTile(
                                body,
                                writer = someone,
                                writeHeader = "1",
                                contentType = contentType,
                            )

                    response.status shouldBe springStatus
                    response.contentAsString shouldBe ""
                    verify(exactly = 0) { store.append(any()) }
                }

                listOf(null, "true").forEach { header ->
                    it("answers 403 for $contentType from a user with header $header") {
                        val store = mockk<TileStore>()

                        val response =
                            mockMvcFor(store, SIGNIN_ON)
                                .writeTile(
                                    body,
                                    writer = someone,
                                    writeHeader = header,
                                    contentType = contentType,
                                )

                        response.status shouldBe 403
                        response.contentAsString shouldBe ""
                        verify(exactly = 0) { store.append(any()) }
                    }
                }
            }

            it("answers 403, not 400, to a bad field from a user with no write header") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON).writeTile("""{"x":1,"y":2}""", writer = someone)

                response.status shouldBe 403
                response.contentAsString shouldBe ""
                verify(exactly = 0) { store.append(any()) }
            }
        }

        describe("the tile write route with a bearer token") {
            val someone = Principal { "probe-subject" }

            it("answers 201 and stores the tile for the prober's token, with sign-in on or off") {
                listOf(SIGNIN_ON, SigninSettings.Disabled).forEach { signin ->
                    val store = storeAnswering(5L)
                    val prober = proberAnswering(true)

                    val response =
                        mockMvcFor(store, signin, prober)
                            .writeTile(RED_TILE, authorization = PROBER_AUTHORIZATION)

                    response.status shouldBe 201
                    verify(exactly = 1) { prober.accepts(PROBER_AUTHORIZATION) }
                    verify(exactly = 1) { store.append(RED) }
                }
            }

            it("answers 401 with no body, and stores nothing, for a token the check refuses") {
                val store = mockk<TileStore>()
                val prober = proberAnswering(false)

                val response =
                    mockMvcFor(store, SIGNIN_ON, prober)
                        .writeTile(RED_TILE, authorization = PROBER_AUTHORIZATION)

                response.status shouldBe 401
                response.contentAsString shouldBe ""
                verify(exactly = 1) { prober.accepts(PROBER_AUTHORIZATION) }
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 401 to a bad token even from a signed-in user with the write header") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON, proberAnswering(false))
                        .writeTile(
                            RED_TILE,
                            writer = someone,
                            writeHeader = "1",
                            authorization = PROBER_AUTHORIZATION,
                        )

                response.status shouldBe 401
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 401, not 400, to a bad token sent with a body it cannot read") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON, proberAnswering(false))
                        .writeTile("{", authorization = PROBER_AUTHORIZATION)

                response.status shouldBe 401
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 400 naming the field for the prober's token with a bad field") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(store, SIGNIN_ON, proberAnswering(true))
                        .writeTile("""{"x":1,"y":2}""", authorization = PROBER_AUTHORIZATION)

                response.status shouldBe 400
                response.contentAsString shouldContain "color is required"
            }
        }

        describe("the sign-in test write refusal of the tile write route") {
            it(
                "answers 403 with the refusal's error, and stores nothing, to a sign-in test write"
            ) {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(
                            store,
                            SIGNIN_ON,
                            signinTest = signinTestAnswering(SIGNIN_TEST_REFUSAL),
                        )
                        .writeTile(
                            RED_TILE,
                            writer = Principal { "kore-signin-test-probe" },
                            writeHeader = "1",
                        )

                response.status shouldBe 403
                response.contentAsString shouldContain "Sign in with another user name to write"
                verify(exactly = 0) { store.append(any()) }
            }

            it("answers 403 with the error text that the sign-in test rule gives for the refusal") {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(
                            store,
                            SIGNIN_ON,
                            signinTest = signinTestAnswering(SIGNIN_TEST_NO_USER_NAME_REFUSAL),
                        )
                        .writeTile(RED_TILE, writer = Principal { "" }, writeHeader = "1")

                response.status shouldBe 403
                response.contentAsString shouldContain SIGNIN_TEST_NO_USER_NAME_REFUSAL
                verify(exactly = 0) { store.append(any()) }
            }

            it(
                "answers 403 to a sign-in test write to the probe cell without asking the probe limit"
            ) {
                val store = mockk<TileStore>()
                val limit = mockk<ProbeWriteLimit>()

                val response =
                    mockMvcFor(
                            store,
                            SIGNIN_ON,
                            probeLimit = limit,
                            signinTest = signinTestAnswering(SIGNIN_TEST_REFUSAL),
                        )
                        .writeTile(
                            cellBody(-1, -1),
                            writer = Principal { "kore-signin-test-probe" },
                            writeHeader = "1",
                        )

                response.status shouldBe 403
                verify(exactly = 0) { store.append(any()) }
            }

            it(
                "answers 403 to a body it cannot read from a sign-in test user, and stores nothing"
            ) {
                val store = mockk<TileStore>()

                val response =
                    mockMvcFor(
                            store,
                            SIGNIN_ON,
                            signinTest = signinTestAnswering(SIGNIN_TEST_REFUSAL),
                        )
                        .writeTile(
                            "{",
                            writer = Principal { "kore-signin-test-probe" },
                            writeHeader = "1",
                        )

                response.status shouldBe 403
                verify(exactly = 0) { store.append(any()) }
            }

            it(
                "leaves a bearer write to the prober's own check, whatever the sign-in test rule says"
            ) {
                val store = storeAnswering(9L)
                val rule = signinTestAnswering(SIGNIN_TEST_REFUSAL)

                val response =
                    mockMvcFor(
                            store,
                            SIGNIN_ON,
                            proberAnswering(true),
                            signinTest = rule,
                        )
                        .writeTile(RED_TILE, authorization = PROBER_AUTHORIZATION)

                response.status shouldBe 201
                verify(exactly = 0) { rule.refusalText(any()) }
                verify(exactly = 1) { store.append(RED) }
            }
        }

        describe("the tile read route") {
            it("answers the board that the snapshot reads, with its seq") {
                val snapshot = snapshotAnswering(TileBoard(3L, listOf(RED)))
                val routes = mockMvcReading(mockk(), snapshot)

                val response = routes.perform(get("/api/tiles")).andReturn().response

                response.status shouldBe 200
                response.contentAsString shouldBe
                    """{"seq":3,"tiles":[{"x":1,"y":2,"color":"#ff0000"}]}"""
                verify(exactly = 1) { snapshot.read() }
            }
        }
    })
