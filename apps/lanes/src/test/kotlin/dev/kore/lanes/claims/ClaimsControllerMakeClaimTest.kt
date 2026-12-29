package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyInt
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class ClaimsControllerMakeClaimTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val port = FakeGitHubPort().apply {
        hold(
            number = 11,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
    }
    private val validBody = """{"leaf":11,"sandbox":"sbx-1","role":"worker"}"""

    @Test
    fun `returns 404 and writes nothing while the lanes-claims flag is off`() {
        val portSpy = mock(GitHubPort::class.java)
        val controller = ClaimsController(storeProvider, gate, { false }, portSpy)

        val response = controller.makeClaim("Bearer any-token", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store, storeProvider, portSpy)
    }

    @Test
    fun `returns 503 and writes nothing while the flag is on but the store is not available`() {
        given(storeProvider.getIfUnique()).willReturn(null)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)

        val response = controller.makeClaim("Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("no-durable-store")
        verifyNoInteractions(gate, store)
    }

    @Test
    fun `returns 403 when the token lacks the make-claim scope`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.makeClaim("Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }

    @Test
    fun `returns 201 and the claim when making a claim on a free leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-1"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `returns 422 with leaf-not-eligible, the reason and the next text when the leaf has an open blocker`() {
        port.hold(
            number = 20,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(21),
        )
        port.hold(number = 21, state = IssueState.OPEN)
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim(
            "Bearer t",
            """{"leaf":20,"sandbox":"sbx-1","role":"worker"}""",
            "idempotency-key-20",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY)
        val error = response.body as LeafNotEligibleBody
        assertThat(error.code).isEqualTo("leaf-not-eligible")
        assertThat(error.reason).isEqualTo("has-open-blocker")
        assertThat(error.next).isEqualTo("Wait until the blocker closes.")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), any())
    }

    @Test
    fun `gives the next text of each eligibility reason when the leaf is not eligible`() {
        val cases = listOf(
            EligibilityCase(31, "issue-closed", "Pick an open leaf.") {
                port.hold(number = 31, state = IssueState.CLOSED)
            },
            EligibilityCase(32, "has-sub-issues", "Claim one of its sub-issues.") {
                port.hold(number = 32, labels = listOf("ready-for-agent"), subIssueCount = 1)
            },
            EligibilityCase(33, "has-open-blocker", "Wait until the blocker closes.") {
                port.hold(number = 33, labels = listOf("ready-for-agent"), openBlockers = listOf(34))
                port.hold(number = 34, state = IssueState.OPEN)
            },
            EligibilityCase(35, "not-ready-for-agent", "Wait until ticket review passes.") {
                port.hold(number = 35, labels = emptyList())
            },
            EligibilityCase(36, "pull-request-open", "Wait until the pull request closes or merges.") {
                port.hold(number = 36, labels = listOf("ready-for-agent"))
                port.holdPullRequest(90, "PR", listOf(36))
            },
        )
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        cases.forEach { case ->
            case.prepare()
            val response = controller.makeClaim(
                "Bearer t",
                """{"leaf":${case.leaf},"sandbox":"sbx-1","role":"worker"}""",
                "idempotency-key-${case.leaf}",
            )

            assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY)
            val error = response.body as LeafNotEligibleBody
            assertThat(error.code).isEqualTo("leaf-not-eligible")
            assertThat(error.reason).isEqualTo(case.reason)
            assertThat(error.next).isEqualTo(case.next)
        }
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), any())
    }

    @Test
    fun `returns 200 with the stored claim for the same idempotency key after the leaf is no longer eligible`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-1")).willReturn(claim)
        port.hold(number = 11, state = IssueState.CLOSED)

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), any())
    }

    @Test
    fun `returns 200 with the open claim of the same leaf, sandbox and role after the leaf is no longer eligible`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(claim))
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-2"))
            .willReturn(ClaimOutcome.Done(claim))
        port.hold(number = 11, state = IssueState.CLOSED)

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
        verify(store).open(11, "sbx-1", Role.WORKER, "idempotency-key-2")
    }

    @Test
    fun `replays a stored refusal without asking GitHub whether the leaf is eligible`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val closedPort = mock(GitHubPort::class.java)
        given(closedPort.issue(11)).willReturn(
            GitHubResult.Done(
                IssueView(
                    number = 11,
                    state = IssueState.CLOSED,
                    labels = listOf("ready-for-agent"),
                    assignees = emptyList(),
                    subIssueCount = 0,
                    openBlockers = emptyList(),
                ),
            ),
        )
        val controller = ClaimsController(storeProvider, gate, flagOn, closedPort)
        admit()
        given(store.storedOutcome("idempotency-key-refused", 11, "sbx-1", Role.WORKER))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-refused")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        verifyNoInteractions(closedPort)
    }

    @Test
    fun `gives the next text of each GitHub refusal code`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val cases = listOf(
            "issue-not-found" to "No issue has this leaf number. Correct the leaf number, then call this route again.",
            "github-unavailable" to
                "Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later.",
        )
        cases.forEach { (code, next) ->
            val refusingPort = mock(GitHubPort::class.java)
            given(refusingPort.issue(11)).willReturn(GitHubResult.Refused(code, "m"))
            val controller = ClaimsController(storeProvider, gate, flagOn, refusingPort)
            admit()

            val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-$code")

            assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
            val error = response.body as ErrorBody
            assertThat(error.code).isEqualTo(code)
            assertThat(error.message).isEqualTo("m")
            assertThat(error.next).isEqualTo(next)
        }
    }

    @Test
    fun `returns 200 and the same claim on a repeated call with the same idempotency key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-1")).willReturn(claim)
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-1"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `returns 200 and the same claim on a new call with the same leaf and sandbox but a different idempotency key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        val claim = Claim(
            key = "c-1",
            leaf = 11,
            sandbox = "sbx-1",
            role = Role.WORKER,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
        )
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(claim))
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-2"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller.makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
    }

    @Test
    fun `returns 409 with code leaf-already-claimed when another sandbox holds the leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.open(11, "sbx-2", Role.WORKER, "idempotency-key-2"))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"sandbox":"sbx-2","role":"worker"}""", "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.next).contains("To try this leaf again after the claim ends, send a new Idempotency-Key")
    }

    @Test
    fun `returns 400 when the body has no leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim("Bearer t", """{"sandbox":"sbx-1","role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the body has no sandbox`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the body has no role`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":11,"sandbox":"sbx-1"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the idempotency key is missing`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim("Bearer t", validBody, null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    @Test
    fun `returns 400 when the leaf is less than 1`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val controller = ClaimsController(storeProvider, gate, flagOn, port)
        admit()

        val response = controller.makeClaim("Bearer t", """{"leaf":0,"sandbox":"sbx-1","role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
    }

    private data class EligibilityCase(
        val leaf: Int,
        val reason: String,
        val next: String,
        val prepare: () -> Unit,
    )

    private fun admit() {
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))
    }
}
