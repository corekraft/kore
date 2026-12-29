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
    fun `reads the bearer scheme in any letter case`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("read")))

        assertThat(gate.check("bearer $token", "read")).isEqualTo(GateVerdict.Admitted("caller"))
    }

    @Test
    fun `admits a lane call from a token that holds the scope and names the product of the lane`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("write-lane-record"), "own-lane"))

        assertThat(gate.checkLane("Bearer $token", "write-lane-record", "own-lane"))
            .isEqualTo(GateVerdict.Admitted("caller"))
    }

    @Test
    fun `refuses a lane call from a token that names another product, as forbidden, and names the lane`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("read-lane-record"), "other-lane"))

        val verdict = gate.checkLane("Bearer $token", "read-lane-record", "own-lane")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.FORBIDDEN)
            assertThat(refusal.error.code).isEqualTo("forbidden")
            assertThat(refusal.error.message).contains("own-lane")
            assertThat(refusal.error.message).doesNotContain("other-lane")
        }
    }

    @Test
    fun `refuses a lane call from a token with no product claim, even when it holds the scope`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("person", setOf("read-lane-record")))

        val verdict = gate.checkLane("Bearer $token", "read-lane-record", "own-lane")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.FORBIDDEN)
            assertThat(refusal.error.code).isEqualTo("forbidden")
            assertThat(refusal.error.message).contains("kore_product")
        }
    }

    @Test
    fun `refuses a lane call from a token that names its product but lacks the scope, and names the scope`() {
        given(authorizer.authorize(token)).willReturn(AuthorizedToken("caller", setOf("make-claim"), "own-lane"))

        val verdict = gate.checkLane("Bearer $token", "write-lane-record", "own-lane")

        assertThat(verdict).isInstanceOfSatisfying(GateVerdict.Refused::class.java) { refusal ->
            assertThat(refusal.status).isEqualTo(HttpStatus.FORBIDDEN)
            assertThat(refusal.error.message).contains("`write-lane-record`")
        }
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
}
