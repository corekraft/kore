package dev.kore.bff.wayfinder

import dev.kore.bff.PostgresForTests
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.registration.RegistrationCredentialCheck
import dev.kore.bff.registration.RegistrationSenders
import dev.kore.bff.withPool
import io.kotest.core.spec.style.DescribeSpec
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
private val MAPPER = JsonMapper.builder().build()
private val EXAMPLE = File("../schema/wayfinder-graph.example.json").readText()
private val SUBJECTS = mapOf("lanes-token" to LANES_ACCOUNT, "agent-token" to AGENT_ACCOUNT)
private val CREDENTIAL =
    RegistrationCredentialCheck(
        JwtDecoder { token ->
            val subject = SUBJECTS[token] ?: throw JwtException("The token is not known.")
            Jwt.withTokenValue(token).header("alg", "RS256").claim("sub", subject).build()
        },
        RegistrationSenders.parse("$LANES_ACCOUNT,$AGENT_ACCOUNT"),
    )

private fun flagStates(on: Boolean): FlagStates =
    FlagStates(readStateFile = { """{"$WAYFINDER_FLAG":$on}""" })

private fun graphAt(version: Long): String =
    (MAPPER.readTree(EXAMPLE) as ObjectNode).put("version", version).toString()

private fun mvcWith(
    store: WayfinderGraphStore,
    flagOn: Boolean = true,
): MockMvc =
    MockMvcBuilders.standaloneSetup(
            WayfinderGraphController(
                flagStates(flagOn),
                WayfinderGraphRoute(CREDENTIAL, LANES_ACCOUNT, store::put),
            )
        )
        .build()

class WayfinderGraphEndToEndTest :
    DescribeSpec({
        describe("the route of the lane graph, run against a real database") {
            it(
                "stores version 5 from Lanes, keeps it when version 4 follows, and refuses an agent with 403"
            ) {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)
                    val mvc = mvcWith(store)

                    val first =
                        mvc.perform(
                                put(WAYFINDER_PATH)
                                    .header(HttpHeaders.AUTHORIZATION, "Bearer lanes-token")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(graphAt(5))
                            )
                            .andReturn()
                            .response
                    first.status shouldBe 202
                    first.contentAsString shouldContain "\"stored\":true"

                    val second =
                        mvc.perform(
                                put(WAYFINDER_PATH)
                                    .header(HttpHeaders.AUTHORIZATION, "Bearer lanes-token")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(graphAt(4))
                            )
                            .andReturn()
                            .response
                    second.status shouldBe 202
                    second.contentAsString shouldContain "\"stored\":false"
                    store.newest()?.version shouldBe 5

                    val outside =
                        mvc.perform(
                                put(WAYFINDER_PATH)
                                    .header(HttpHeaders.AUTHORIZATION, "Bearer agent-token")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(graphAt(6))
                            )
                            .andReturn()
                            .response
                    outside.status shouldBe 403
                    store.newest()?.version shouldBe 5
                }
            }

            it("answers 404 and stores nothing from Lanes while the flag is off") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)
                    val mvc = mvcWith(store, flagOn = false)

                    val response =
                        mvc.perform(
                                put(WAYFINDER_PATH)
                                    .header(HttpHeaders.AUTHORIZATION, "Bearer lanes-token")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(graphAt(5))
                            )
                            .andReturn()
                            .response
                    response.status shouldBe 404
                    store.newest() shouldBe null
                }
            }

            it("refuses a PUT with no token with 401 and keeps the stored version") {
                val database = PostgresForTests.migratedDatabase()
                withPool(database) { pool ->
                    val store = WayfinderGraphStore(pool)
                    val mvc = mvcWith(store)

                    mvc.perform(
                            put(WAYFINDER_PATH)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer lanes-token")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(graphAt(5))
                        )
                        .andReturn()
                        .response
                        .status shouldBe 202

                    val anonymous =
                        mvc.perform(
                                put(WAYFINDER_PATH)
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(graphAt(6))
                            )
                            .andReturn()
                            .response
                    anonymous.status shouldBe 401
                    store.newest()?.version shouldBe 5
                }
            }
        }
    })
