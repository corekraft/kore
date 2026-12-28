package dev.kore.bff.tiles

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import java.time.Instant
import java.util.UUID
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser

private const val SIGN_IN_TEST_TEXT =
    "This session belongs to a sign-in test user, which only reads. Sign in with another user name to write."

private const val NO_USER_NAME_TEXT =
    "This session carries no `preferred_username`, so it only reads. To write, give the client the `profile` scope, then sign in again."

private fun flagsWith(on: Boolean): FlagStates = mockk {
    every { onNames() } returns if (on) setOf(SIGNIN_TEST_READ_ONLY_FLAG) else emptySet()
}

private fun sessionOf(preferredUsername: String?): OAuth2AuthenticationToken {
    val claims =
        buildMap<String, Any> {
            put("sub", "signin-test-subject")
            if (preferredUsername != null) put("preferred_username", preferredUsername)
        }
    val now = Instant.now()
    val idToken = OidcIdToken(UUID.randomUUID().toString(), now, now.plusSeconds(300), claims)
    val authorities = listOf(SimpleGrantedAuthority("ROLE_USER"))
    val user = DefaultOidcUser(authorities, idToken, "sub")
    return OAuth2AuthenticationToken(user, authorities, "golden-path")
}

class SigninTestWritesTest :
    DescribeSpec({
        describe("the sign-in test user rule") {
            it("names a user whose name starts with kore-signin-test- as a sign-in test user") {
                isSigninTestUser("kore-signin-test-probe") shouldBe true
            }

            it("names a user with no name as a sign-in test user") {
                isSigninTestUser(null) shouldBe true
            }

            it("names a user whose name is empty or blank as a sign-in test user") {
                isSigninTestUser("") shouldBe true
                isSigninTestUser("   ") shouldBe true
            }

            it(
                "names a user whose name starts with the prefix in any letter case as a sign-in test user"
            ) {
                isSigninTestUser("Kore-Signin-Test-probe") shouldBe true
            }

            it("names a user whose name holds the prefix only after its start as another user") {
                isSigninTestUser("probe-kore-signin-test-bob") shouldBe false
            }

            it("names a user with another name as another user") {
                isSigninTestUser("probe-alice") shouldBe false
            }
        }

        describe("the sign-in test write refusal text") {
            it(
                "answers a sign-in test user's session with the sign-in test refusal while the flag is on"
            ) {
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf("kore-signin-test-probe")) shouldBe SIGN_IN_TEST_TEXT
            }

            it(
                "answers a sign-in test user's session in any letter case with the sign-in test refusal"
            ) {
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf("Kore-Signin-Test-probe")) shouldBe SIGN_IN_TEST_TEXT
            }

            it(
                "answers a session with no user name with the no-user-name refusal while the flag is on"
            ) {
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf(null)) shouldBe NO_USER_NAME_TEXT
            }

            it("answers a session with an empty or blank user name with the no-user-name refusal") {
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf("")) shouldBe NO_USER_NAME_TEXT
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf("   ")) shouldBe NO_USER_NAME_TEXT
            }

            it(
                "lets a write from a sign-in test user through with no refusal while the flag is off"
            ) {
                SigninTestWrites(flagsWith(on = false))
                    .refusalText(sessionOf("kore-signin-test-probe")) shouldBe null
            }

            it(
                "lets a write from a session with no user name through with no refusal while the flag is off"
            ) {
                SigninTestWrites(flagsWith(on = false)).refusalText(sessionOf(null)) shouldBe null
            }

            it("lets a write from a session with another user name through with no refusal") {
                SigninTestWrites(flagsWith(on = true))
                    .refusalText(sessionOf("probe-alice")) shouldBe null
            }

            it("lets a write with no session through with no refusal while the flag is on") {
                SigninTestWrites(flagsWith(on = true)).refusalText(null) shouldBe null
            }
        }
    })
