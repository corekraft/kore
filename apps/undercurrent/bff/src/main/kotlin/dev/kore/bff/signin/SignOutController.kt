package dev.kore.bff.signin

import dev.kore.bff.flags.FlagStates
import dev.kore.bff.session.SESSION_END_FLAG
import jakarta.servlet.http.HttpServletRequest
import org.springframework.context.annotation.Conditional
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController

private const val NOT_CONFIRMED =
    "This app signed you out, but the sign-in service did not confirm the end of your sign-in. " +
        "Your sign-in can still be there. It ends by itself within 10 hours. " +
        "To try again, select Sign in again, then Sign out."

data class SignOutRefusal(val message: String)

@RestController
@Conditional(SigninEnabledCondition::class)
class SignOutController(
    private val flags: FlagStates,
    private val provider: IdentityProviderSignOut,
) {
    @PostMapping("/api/logout")
    fun signOut(
        @AuthenticationPrincipal user: OidcUser?,
        request: HttpServletRequest,
    ): ResponseEntity<SignOutRefusal> {
        if (SESSION_END_FLAG !in flags.onNames()) return ResponseEntity.notFound().build()
        val confirmed = user != null && provider.end(user.idToken.tokenValue)
        request.getSession(false)?.invalidate()
        SecurityContextHolder.clearContext()
        return if (confirmed) {
            ResponseEntity.noContent().build()
        } else {
            ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(SignOutRefusal(NOT_CONFIRMED))
        }
    }
}
