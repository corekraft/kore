package dev.kore.bff.signin

import com.fasterxml.jackson.annotation.JsonInclude
import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SESSION_END_FLAG
import dev.kore.bff.session.SESSION_LIMIT
import java.time.Clock
import java.time.Duration
import org.springframework.context.annotation.Conditional
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@Conditional(SigninEnabledCondition::class)
class WhoamiController(
    private val flags: FlagStates,
    private val clock: Clock,
) {
    @GetMapping("/api/whoami")
    fun whoami(
        @AuthenticationPrincipal user: OidcUser?,
        csrf: CsrfToken?,
    ): WhoamiResponse =
        if (SESSION_END_FLAG in flags.onNames()) {
            WhoamiResponse(
                signedIn = true,
                secondsLeft = user?.let(::secondsLeft),
                csrf = csrf?.let { CsrfAnswer(it.headerName, it.token) },
            )
        } else {
            WhoamiResponse(signedIn = true)
        }

    private fun secondsLeft(user: OidcUser): Long? =
        user.authenticatedAt?.let {
            Duration.between(clock.instant(), it.plus(SESSION_LIMIT)).seconds
        }
}

@JsonInclude(JsonInclude.Include.NON_NULL)
data class WhoamiResponse(
    val signedIn: Boolean,
    val secondsLeft: Long? = null,
    val csrf: CsrfAnswer? = null,
)

data class CsrfAnswer(
    val header: String,
    val token: String,
)
