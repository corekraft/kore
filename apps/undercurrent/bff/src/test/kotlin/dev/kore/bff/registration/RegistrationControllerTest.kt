package dev.kore.bff.registration

import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.JsonNode

private object AcceptingAppender : RegistrationAppender {
    override fun append(report: JsonNode): AppendResult = AppendResult.Appended
}

private fun flagStates(on: Boolean): FlagStates =
    FlagStates(readStateFile = { """{"$REGISTRATION_FLAG":$on}""" })

private fun postWith(
    on: Boolean,
    route: RegistrationRoute?,
): MvcResult =
    MockMvcBuilders.standaloneSetup(RegistrationController(flagStates(on), route))
        .build()
        .perform(post(REGISTRATION_PATH).contentType("application/json").content("{}"))
        .andReturn()

class RegistrationControllerTest :
    DescribeSpec({
        describe("the registration controller") {
            val route = RegistrationRoute(RegistrationCredentialCheck(null), AcceptingAppender)

            it("answers 404 with an empty body when the flag is off") {
                val result = postWith(on = false, route = route)
                result.response.status shouldBe 404
                result.response.contentAsString shouldBe ""
            }

            it("answers 401 with a cause and a fix when the flag is on and no credential came") {
                val result = postWith(on = true, route = route)
                result.response.status shouldBe 401
                result.response.contentAsString shouldContain "\"cause\""
                result.response.contentAsString shouldContain "\"fix\""
            }

            it("answers 503 with a cause and a fix when the flag is on and no database is set up") {
                val result = postWith(on = true, route = null)
                result.response.status shouldBe 503
                result.response.contentAsString shouldContain "\"cause\""
                result.response.contentAsString shouldContain "\"fix\""
            }
        }
    })
