package dev.kore.lanes.security

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class BearerGateTest {
    private val authorizer = mock(Authorizer::class.java)
    private val gate = BearerGate(authorizer)
    private val token = listOf("probe", "read", "token").joinToString("-")

    @Test
    fun `refuses a call with no Authorization header as unauthorized, without asking the authorizer`() {
        val verdict = gate.check(null, "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.UNAUTHORIZED)
            assertThat(refusal.error.code).isEqualTo("unauthorized")
            assertThat(refusal.error.next).contains("Authorization: Bearer")
        }
        verifyNoInteractions(authorizer)
    }

    @Test
    fun `refuses a header that is not a bearer token as unauthorized`() {
        val verdict = gate.check("Basic dXNlcjpwYXNz", "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.UNAUTHORIZED)
            assertThat(refusal.error.code).isEqualTo("unauthorized")
        }
        verifyNoInteractions(authorizer)
    }

    @Test
    fun `refuses a bearer header with no token after the scheme as unauthorized`() {
        val verdict = gate.check("Bearer   ", "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.UNAUTHORIZED)
        }
        verifyNoInteractions(authorizer)
    }

    @Test
    fun `refuses a token the authorizer does not know as unauthorized, and never repeats the token`() {
        given(authorizer.authorize(token)).willReturn(null)

        val verdict = gate.check("Bearer $token", "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.UNAUTHORIZED)
            assertThat(refusal.error.code).isEqualTo("unauthorized")
            assertThat(refusal.error.toString()).doesNotContain(token)
        }
    }

    @Test
    fun `refuses a token that lacks the required scope as forbidden, and names the scope`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("make-claim")))

        val verdict = gate.check("Bearer $token", "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.FORBIDDEN)
            assertThat(refusal.error.code).isEqualTo("forbidden")
            assertThat(refusal.error.message).contains("`read`")
        }
    }

    @Test
    fun `admits a token that holds the required scope`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("read", "make-claim")))

        assertThat(gate.check("Bearer $token", "read")).isEqualTo(GateVerdict.Admitted("caller"))
    }

    @Test
    fun `carries the kore_product claim of an admitted token to the route`() {
        given(authorizer.authorize(token)).willReturn(
            AuthorizedToken("caller", setOf("read-lane-record"), ProductClaim.One("alpha")),
        )

        assertThat(gate.check("Bearer $token", "read-lane-record"))
            .isEqualTo(GateVerdict.Admitted("caller", ProductClaim.One("alpha")))
    }

    @Test
    fun `reads the bearer scheme in any letter case`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("read")))

        assertThat(gate.check("bearer $token", "read")).isEqualTo(GateVerdict.Admitted("caller"))
    }

    @Test
    fun `refuses a token with a blank identity as unauthorized`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("", setOf("read")))

        val verdict = gate.check("Bearer $token", "read")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.UNAUTHORIZED)
            assertThat(refusal.error.code).isEqualTo("unauthorized")
        }
    }

    @Test
    fun `admits a token that holds one of the accepted scopes, and carries only the accepted scopes it holds`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("order-queue", "read")))

        val verdict = gate.checkAnyOf("Bearer $token", setOf("make-claim", "order-queue"))

        assertThat(verdict).isEqualTo(GateVerdict.Admitted("caller", heldScopes = setOf("order-queue")))
    }

    @Test
    fun `refuses a token that holds none of the accepted scopes as forbidden, and names each accepted scope`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("read")))

        val verdict = gate.checkAnyOf("Bearer $token", setOf("make-claim", "order-queue"))

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.FORBIDDEN)
            assertThat(refusal.error.code).isEqualTo("forbidden")
            assertThat(refusal.error.message).contains("`make-claim`", "`order-queue`")
        }
    }
}
