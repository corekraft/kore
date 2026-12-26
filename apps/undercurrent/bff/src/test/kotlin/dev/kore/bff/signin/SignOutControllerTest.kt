package dev.kore.bff.signin

import dev.kore.bff.flags.FlagStates
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import java.time.Instant
import java.util.UUID
import org.springframework.http.HttpStatus
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser

private val idToken = UUID.randomUUID().toString()

private val user =
    DefaultOidcUser(
        listOf(SimpleGrantedAuthority("ROLE_USER")),
        OidcIdToken(
            idToken,
            Instant.parse("2026-01-05T08:00:00Z"),
            Instant.parse("2026-01-05T08:05:00Z"),
            mapOf("sub" to "probe-subject"),
        ),
    )

private fun flags(on: Boolean) =
    FlagStates(readStateFile = { if (on) """{"undercurrent.session-end":true}""" else "{}" })

private fun requestWith(session: MockHttpSession) =
    MockHttpServletRequest("POST", "/api/logout").apply { setSession(session) }

class SignOutControllerTest :
    DescribeSpec({
        describe("the sign-out route") {
            it("ends the sign-in at the identity provider and the session of this app") {
                val provider = mockk<IdentityProviderSignOut>()
                every { provider.end(idToken) } returns true
                val session = MockHttpSession()

                val answer =
                    SignOutController(flags(on = true), provider)
                        .signOut(user, requestWith(session))

                answer.statusCode shouldBe HttpStatus.NO_CONTENT
                session.isInvalid shouldBe true
                verify(exactly = 1) { provider.end(idToken) }
            }

            it("ends the session of this app and says so when the provider does not confirm") {
                val provider = mockk<IdentityProviderSignOut>()
                every { provider.end(any()) } returns false
                val session = MockHttpSession()

                val answer =
                    SignOutController(flags(on = true), provider)
                        .signOut(user, requestWith(session))

                answer.statusCode shouldBe HttpStatus.BAD_GATEWAY
                answer.body shouldBe
                    SignOutRefusal(
                        "This app signed you out, but the sign-in service did not confirm the end " +
                            "of your sign-in. Your sign-in can still be there. It ends by " +
                            "itself within 10 hours. To try again, select Sign in again, " +
                            "then Sign out."
                    )
                session.isInvalid shouldBe true
            }

            it("can be sent again after a run that stopped partway, and sent twice") {
                val provider = mockk<IdentityProviderSignOut>()
                every { provider.end(idToken) } throws IllegalStateException("stop") andThen true
                val request = requestWith(MockHttpSession())
                val controller = SignOutController(flags(on = true), provider)

                shouldThrow<IllegalStateException> { controller.signOut(user, request) }
                request.getSession(false).shouldNotBeNull()
                repeat(2) { controller.signOut(user, request).statusCode.value() shouldBe 204 }
                request.getSession(false).shouldBeNull()
            }

            it("answers 404 and ends nothing while the session end flag is off") {
                val provider = mockk<IdentityProviderSignOut>()
                val session = MockHttpSession()
                val answer =
                    SignOutController(flags(on = false), provider)
                        .signOut(user, requestWith(session))
                answer.statusCode shouldBe HttpStatus.NOT_FOUND
                session.isInvalid shouldBe false
                verify(exactly = 0) { provider.end(any()) }
            }
        }
    })
