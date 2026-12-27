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

        describe("the sign-in test writes") {
            it("refuses a write from a signed-in sign-in test user while the flag is on") {
                SigninTestWrites(flagsWith(on = true))
                    .refuses(sessionOf("kore-signin-test-probe")) shouldBe true
            }

            it("refuses a write from a signed-in session with no user name while the flag is on") {
                SigninTestWrites(flagsWith(on = true)).refuses(sessionOf(null)) shouldBe true
            }

            it("lets a write from a sign-in test user through while the flag is off") {
                SigninTestWrites(flagsWith(on = false))
                    .refuses(sessionOf("kore-signin-test-probe")) shouldBe false
            }

            it("lets a write from a session with another user name through while the flag is on") {
                SigninTestWrites(flagsWith(on = true)).refuses(sessionOf("probe-alice")) shouldBe
                    false
            }

            it("lets a write with no session through while the flag is on") {
                SigninTestWrites(flagsWith(on = true)).refuses(null) shouldBe false
            }
        }
    })
