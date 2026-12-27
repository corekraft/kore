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

private const val SIGNIN_TEST_PREFIX = "kore-signin-test-"
private const val PREFERRED_USERNAME = "preferred_username"

fun isSigninTestUser(preferredUsername: String?): Boolean =
    preferredUsername.isNullOrBlank() ||
        preferredUsername.startsWith(SIGNIN_TEST_PREFIX, ignoreCase = true)

class SigninTestWrites(private val flags: FlagStates) {
    fun refuses(principal: Principal?): Boolean =
        principal != null &&
            SIGNIN_TEST_READ_ONLY_FLAG in flags.onNames() &&
            isSigninTestUser(preferredUsernameOf(principal))

    private fun preferredUsernameOf(principal: Principal): String? =
        ((principal as? Authentication)?.principal as? OidcUser)?.getClaimAsString(
            PREFERRED_USERNAME
        )
}

@Configuration(proxyBeanMethods = false)
class SigninTestWritesConfiguration {
    @Bean fun signinTestWrites(flags: FlagStates): SigninTestWrites = SigninTestWrites(flags)
}
