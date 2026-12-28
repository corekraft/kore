package dev.kore.bff.tiles

import dev.kore.bff.flags.FlagStates
import java.security.Principal
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.core.oidc.user.OidcUser

const val SIGNIN_TEST_READ_ONLY_FLAG = "undercurrent.signin-test-read-only"

const val SIGNIN_TEST_REFUSAL =
    "This session belongs to a sign-in test user, which only reads. Sign in with another user name to write."

const val SIGNIN_TEST_NO_USER_NAME_REFUSAL =
    "This session carries no `preferred_username`, so it only reads. To write, give the client the `profile` scope, then sign in again."

private const val SIGNIN_TEST_PREFIX = "kore-signin-test-"
private const val PREFERRED_USERNAME = "preferred_username"

fun isSigninTestUser(preferredUsername: String?): Boolean =
    preferredUsername.isNullOrBlank() ||
        preferredUsername.startsWith(SIGNIN_TEST_PREFIX, ignoreCase = true)

class SigninTestWrites(private val flags: FlagStates) {
    fun refusalText(principal: Principal?): String? {
        if (principal == null || SIGNIN_TEST_READ_ONLY_FLAG !in flags.onNames()) return null
        val preferredUsername = preferredUsernameOf(principal)
        return when {
            preferredUsername.isNullOrBlank() -> SIGNIN_TEST_NO_USER_NAME_REFUSAL
            isSigninTestUser(preferredUsername) -> SIGNIN_TEST_REFUSAL
            else -> null
        }
    }

    private fun preferredUsernameOf(principal: Principal): String? =
        ((principal as? Authentication)?.principal as? OidcUser)?.getClaimAsString(
            PREFERRED_USERNAME
        )
}

@Configuration(proxyBeanMethods = false)
class SigninTestWritesConfiguration {
    @Bean fun signinTestWrites(flags: FlagStates): SigninTestWrites = SigninTestWrites(flags)
}
