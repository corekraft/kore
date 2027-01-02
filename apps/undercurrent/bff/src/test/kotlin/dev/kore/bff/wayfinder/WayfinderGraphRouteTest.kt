package dev.kore.bff.wayfinder

import dev.kore.bff.registration.RegistrationCredentialCheck
import dev.kore.bff.registration.RegistrationSenders
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.io.File
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

private val SUBJECTS = mapOf("lanes-token" to "lanes", "agent-token" to "agent-runtime")
private val CREDENTIAL =
    RegistrationCredentialCheck(
        JwtDecoder { token ->
            val subject = SUBJECTS[token] ?: throw JwtException("The token is not known.")
            Jwt.withTokenValue(token).header("alg", "RS256").claim("sub", subject).build()
        },
        RegistrationSenders.parse("lanes,agent-runtime"),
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
                    WayfinderGraphRoute(CREDENTIAL) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route.answer(false, "Bearer lanes-token") { GRAPH.toByteArray() }.status shouldBe
                    404
                stored.shouldBeEmpty()
            }

            it("refuses a request with no token with 401") {
                val route =
                    WayfinderGraphRoute(CREDENTIAL) { version, _ -> PutResult.Stored(version) }

                route.answer(true, null) { GRAPH.toByteArray() }.status shouldBe 401
            }

            it("refuses a token of another subject with 403 and stores nothing") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL) { version, _ ->
                        stored += version
                        PutResult.Stored(version)
                    }

                route.answer(true, "Bearer agent-token") { GRAPH.toByteArray() }.status shouldBe 403
                stored.shouldBeEmpty()
            }

            it("stores the graph of Lanes and answers 202 with its version") {
                val stored = mutableListOf<Long>()
                val route =
                    WayfinderGraphRoute(CREDENTIAL) { version, _ ->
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
                    WayfinderGraphRoute(CREDENTIAL) { version, _ ->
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
                    WayfinderGraphRoute(CREDENTIAL) { _, _ -> PutResult.Unavailable("Down.") }

                route.answer(true, "Bearer lanes-token") { GRAPH.toByteArray() }.status shouldBe 503
            }
        }
    })
