package dev.kore.bff.wayfinder

import dev.kore.bff.flags.FlagStates
import dev.kore.bff.registration.RegistrationCredentialCheck
import dev.kore.bff.registration.RegistrationSenders
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.io.File
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

private const val LANES_ACCOUNT = "system:serviceaccount:undercurrent:lanes"
private const val AGENT_ACCOUNT = "system:serviceaccount:undercurrent:agent-runtime"
private val SUBJECTS = mapOf("lanes-token" to LANES_ACCOUNT, "agent-token" to AGENT_ACCOUNT)
private val CREDENTIAL =
    RegistrationCredentialCheck(
        JwtDecoder { token ->
            val subject = SUBJECTS[token] ?: throw JwtException("The token is not known.")
            Jwt.withTokenValue(token).header("alg", "RS256").claim("sub", subject).build()
        },
        RegistrationSenders.parse("$LANES_ACCOUNT,$AGENT_ACCOUNT"),
    )
private val GRAPH: String =
    (JsonMapper.builder()
            .build()
            .readTree(File("../schema/wayfinder-graph.example.json").readText()) as ObjectNode)
        .put("version", 5)
        .toString()

class WayfinderGraphRouteTest :
    DescribeSpec({
        describe("the route of the lane graph") {
            it("answers 404 and stores nothing while the flag is off") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route.answer(false, "Bearer lanes-token") { GRAPH.toByteArray() }.status shouldBe
                    404
                stored.shouldBeEmpty()
            }

            it("refuses a request with no token with 401 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route.answer(true, null) { GRAPH.toByteArray() }.status shouldBe 401
                stored.shouldBeEmpty()
            }

            it("refuses a body over 64 KiB with 413 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route
                    .answer(true, "Bearer lanes-token") { ByteArray(64 * 1024 + 1) }
                    .status shouldBe 413
                stored.shouldBeEmpty()
            }

            it("refuses a body that is not JSON with 400 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route
                    .answer(true, "Bearer lanes-token") { "not json".toByteArray() }
                    .status shouldBe 400
                stored.shouldBeEmpty()
            }

            it("refuses a token of another subject with 403 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route.answer(true, "Bearer agent-token") { GRAPH.toByteArray() }.status shouldBe 403
                stored.shouldBeEmpty()
            }

            it("stores the graph of Lanes and answers 202 with its version") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                val answer = route.answer(true, "Bearer lanes-token") { GRAPH.toByteArray() }

                answer.status shouldBe 202
                answer.json shouldContain "\"version\":5"
                stored shouldBe listOf(5L)
            }

            it("names the pointer of each refused field with 422 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }
                val broken = GRAPH.replace(""""version":5""", """"version":5,"colour":1""")

                val answer = route.answer(true, "Bearer lanes-token") { broken.toByteArray() }

                answer.status shouldBe 422
                answer.json shouldContain """"pointer":"${'$'}.colour""""
                stored.shouldBeEmpty()
            }

            it("answers 503 with the cause when the store is down") {
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { _, _ ->
                        PutResult.Unavailable("Down.")
                    }

                val answer = route.answer(true, "Bearer lanes-token") { GRAPH.toByteArray() }

                answer.status shouldBe 503
                answer.json shouldContain "Down."
                answer.json shouldContain "\"fix\""
            }

            it(
                "answers 202 with stored false and the kept version when the store keeps the newer version"
            ) {
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { _, _ -> PutResult.Kept(5) }

                val answer = route.answer(true, "Bearer lanes-token") { GRAPH.toByteArray() }

                answer.status shouldBe 202
                answer.json shouldContain "\"stored\":false"
                answer.json shouldContain "\"version\":5"
            }

            it(
                "refuses the Lanes token with 403 and names the setting when no Lanes subject is set"
            ) {
                val route = WayfinderGraphRoute(CREDENTIAL, null) { _, _ -> PutResult.Stored(5) }

                val answer = route.answer(true, "Bearer lanes-token") { GRAPH.toByteArray() }

                answer.status shouldBe 403
                answer.json shouldContain "UNDERCURRENT_WAYFINDER_LANES_SUBJECT"
            }

            it("names the setting in the 403 fix for a token of another subject") {
                val route =
                    WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT) { _, _ -> PutResult.Stored(5) }

                val answer = route.answer(true, "Bearer agent-token") { GRAPH.toByteArray() }

                answer.status shouldBe 403
                answer.json shouldContain "UNDERCURRENT_WAYFINDER_LANES_SUBJECT"
            }
        }

        describe("the HTTP mapping of the lane graph") {
            it("answers the PUT 404 and stores nothing while the flag is off") {
                val stored = mutableListOf<Long>()
                val mvc =
                    mvcFor(flagOn = false) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                mvc.perform(graphPut("Bearer lanes-token")).andReturn().response.status shouldBe 404
                stored.shouldBeEmpty()
            }

            it("stores version 5 from the Lanes token when the flag is on") {
                val stored = mutableListOf<Long>()
                val mvc =
                    mvcFor(flagOn = true) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                val response = mvc.perform(graphPut("Bearer lanes-token")).andReturn().response
                response.status shouldBe 202
                response.contentAsString shouldContain "\"stored\":true"
                stored shouldBe listOf(5L)
            }

            it(
                "refuses the PUT from the agent token with 403 and stores nothing when the flag is on"
            ) {
                val stored = mutableListOf<Long>()
                val mvc =
                    mvcFor(flagOn = true) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                mvc.perform(graphPut("Bearer agent-token")).andReturn().response.status shouldBe 403
                stored.shouldBeEmpty()
            }

            it("answers the PUT 404 with no database set up while the flag is off") {
                val flags = FlagStates(readStateFile = { """{"$WAYFINDER_FLAG":false}""" })
                val mvc =
                    MockMvcBuilders.standaloneSetup(WayfinderGraphController(flags, null)).build()

                mvc.perform(graphPut("Bearer lanes-token")).andReturn().response.status shouldBe 404
            }

            it(
                "answers the PUT 503 with the cause and the fix when no database is set up and the flag is on"
            ) {
                val flags = FlagStates(readStateFile = { """{"$WAYFINDER_FLAG":true}""" })
                val mvc =
                    MockMvcBuilders.standaloneSetup(WayfinderGraphController(flags, null)).build()

                val response = mvc.perform(graphPut("Bearer lanes-token")).andReturn().response
                response.status shouldBe 503
                response.contentAsString shouldContain "\"cause\""
                response.contentAsString shouldContain "spring.datasource.url"
            }
        }
    })

private fun mvcFor(
    flagOn: Boolean,
    store: (Long, String) -> PutResult,
): MockMvc {
    val flags = FlagStates(readStateFile = { """{"$WAYFINDER_FLAG":$flagOn}""" })
    return MockMvcBuilders.standaloneSetup(
            WayfinderGraphController(flags, WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT, store))
        )
        .build()
}

private fun graphPut(authorization: String) =
    put(WAYFINDER_PATH)
        .header(HttpHeaders.AUTHORIZATION, authorization)
        .contentType(MediaType.APPLICATION_JSON)
        .content(GRAPH)
