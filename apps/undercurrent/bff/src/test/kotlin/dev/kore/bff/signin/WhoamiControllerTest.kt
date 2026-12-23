package dev.kore.bff.signin

import dev.kore.bff.flags.FlagStates
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.web.csrf.DefaultCsrfToken

private val SIGNED_IN_AT: Instant = Instant.parse("2026-01-05T08:00:00Z")

private val user =
    DefaultOidcUser(
        listOf(SimpleGrantedAuthority("ROLE_USER")),
        OidcIdToken(
            UUID.randomUUID().toString(),
            SIGNED_IN_AT,
            SIGNED_IN_AT.plusSeconds(300),
            mapOf("sub" to "probe-subject", "auth_time" to SIGNED_IN_AT),
        ),
    )

private val written = UUID.randomUUID().toString()

private val csrf = DefaultCsrfToken("X-CSRF-TOKEN", "_csrf", written)

private fun controller(flags: String) =
    WhoamiController(
        FlagStates(readStateFile = { flags }),
        Clock.fixed(SIGNED_IN_AT.plusSeconds(60), ZoneOffset.UTC),
    )

class WhoamiControllerTest :
    DescribeSpec({
        describe("the whoami route") {
            it("answers only the fixed signed-in value, with no detail about the caller") {
                controller("{}").whoami(user, csrf) shouldBe WhoamiResponse(signedIn = true)
            }

            it("also gives the time left and the write token while the session end flag is on") {
                controller("""{"undercurrent.session-end":true}""").whoami(user, csrf) shouldBe
                    WhoamiResponse(
                        signedIn = true,
                        secondsLeft = 8 * 60 * 60 - 60,
                        csrf = CsrfAnswer("X-CSRF-TOKEN", written),
                    )
            }
        }
    })
