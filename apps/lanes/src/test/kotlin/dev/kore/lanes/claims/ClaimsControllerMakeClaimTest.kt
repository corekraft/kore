package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.sandboxask.FakeSandboxAskPort
import dev.kore.lanes.sandboxask.SandboxAskPort
import dev.kore.lanes.sandboxask.SandboxAskRequest
import dev.kore.lanes.sandboxask.SandboxAskResult
import dev.kore.lanes.sandboxask.SandboxReleaseResult
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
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
import org.springframework.http.HttpStatusCode

class ClaimsControllerMakeClaimTest {
    private val gate = mock(BearerGate::class.java)
    private val store = mock(ClaimStore::class.java)
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<ClaimStore>
    private val sandboxAsk = FakeSandboxAskPort()
    private val port = FakeGitHubPort().apply {
        hold(
            number = 11,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
    }
    private val validBody = """{"leaf":11,"role":"worker"}"""

    private fun controller(
        flags: (String) -> Boolean = flagOn,
        port: GitHubPort = this.port,
        sandboxAsk: SandboxAskPort = this.sandboxAsk,
        log: (String) -> Unit = {},
    ) = ClaimsController(storeProvider, gate, flags, port, sandboxAsk, log = log)

    @Test
    fun `returns 404 and writes nothing while the lanes-claims flag is off`() {
        val portSpy = mock(GitHubPort::class.java)

        val response = controller({ false }, portSpy).makeClaim("Bearer any-token", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, store, storeProvider, portSpy)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 503 and writes nothing while the flag is on but the store is not available`() {
        given(storeProvider.getIfUnique()).willReturn(null)

        val response = controller().makeClaim("Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("no-durable-store")
        verifyNoInteractions(gate, store)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 403 when the token lacks the make-claim scope`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller().makeClaim("Bearer t", validBody)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 201, starts one sandbox and returns the claim when making a claim on a free leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-101", "test-user"))
            .willReturn(ClaimOutcome.Done(claim))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(claim)
        assertThat(sandboxAsk.asks).hasSize(1)
        val ask = sandboxAsk.asks.single()
        assertThat(ask.key).isEqualTo("lanes-claim-3829712fcb58d0cb480ac1165468cb888b71eed321a43ad9")
        assertThat(ask.request.lane).isEqualTo("lanes")
        assertThat(ask.request.product).isEqualTo("lanes")
        assertThat(ask.request.idea).isEqualTo("leaf-11")
        assertThat(ask.request.live).isFalse()
    }

    @Test
    fun `returns 200, the same claim and asks for one sandbox only on a repeated idempotency key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim()
        given(store.storedOutcome("idempotency-key-1", 11, Role.WORKER, "test-user"))
            .willReturn(null, ClaimOutcome.Done(claim))
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-101", "test-user"))
            .willReturn(ClaimOutcome.Done(claim))

        val first = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")
        val repeat = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(first.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(repeat.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(repeat.body).isEqualTo(first.body)
        assertThat(sandboxAsk.asks).hasSize(1)
        assertThat(sandboxAsk.sandboxes).hasSize(1)
    }

    @Test
    fun `returns 200 with the stored claim for the same idempotency key after the leaf is no longer eligible`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim()
        given(store.storedOutcome("idempotency-key-1", 11, Role.WORKER, "test-user"))
            .willReturn(ClaimOutcome.Done(claim))
        port.hold(number = 11, state = IssueState.CLOSED)

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
        assertThat(sandboxAsk.asks).isEmpty()
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
    }

    @Test
    fun `returns 200 with the open claim of the same leaf and role after the leaf is no longer eligible`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim()
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(claim))
        given(store.open(11, "sbx-1", Role.WORKER, "idempotency-key-2", "test-user")).willReturn(ClaimOutcome.Done(claim))
        port.hold(number = 11, state = IssueState.CLOSED)

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(claim)
        assertThat(sandboxAsk.asks).isEmpty()
        assertThat(sandboxAsk.sandboxes).isEmpty()
        verify(store).open(11, "sbx-1", Role.WORKER, "idempotency-key-2", "test-user")
    }

    @Test
    fun `returns 409 with code leaf-already-claimed and starts no sandbox when another role holds the leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(claim(role = Role.ENVOY)))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.next).contains("To try this leaf again after the claim ends, send a new Idempotency-Key")
        assertThat(sandboxAsk.asks).isEmpty()
        verify(store).recordLeafAlreadyClaimed(11, "sbx-1", Role.WORKER, "idempotency-key-2", "test-user", null)
    }

    @Test
    fun `answers 409 leaf-already-claimed and reads no issue from GitHub when another claim holds the leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val portSpy = mock(GitHubPort::class.java)
        given(store.byRequest("idempotency-key-3")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11)))
            .willReturn(listOf(claim(role = Role.ENVOY).copy(holder = "other-holder")))

        val response = controller(port = portSpy).makeClaim("Bearer t", validBody, "idempotency-key-3")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        verifyNoInteractions(portSpy)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 409 with code request-id-reused when the stored request names another leaf or role`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.storedOutcome("idempotency-key-1", 11, Role.WORKER, "test-user"))
            .willThrow(ClaimRequestIdReused("Request ID idempotency-key-1 already asked for leaf 12 and role envoy."))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 422 with leaf-not-eligible and starts no sandbox when the leaf has an open blocker`() {
        port.hold(
            number = 20,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(21),
        )
        port.hold(number = 21, state = IssueState.OPEN)
        given(storeProvider.getIfUnique()).willReturn(store)
        given(store.list(ClaimFilter(open = true, leaf = 20))).willReturn(emptyList())
        admit()

        val response = controller().makeClaim(
            "Bearer t",
            """{"leaf":20,"role":"worker"}""",
            "idempotency-key-20",
        )

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY)
        val error = response.body as LeafNotEligibleBody
        assertThat(error.code).isEqualTo("leaf-not-eligible")
        assertThat(error.reason).isEqualTo("has-open-blocker")
        assertThat(error.next).isEqualTo("Wait until the blocker closes.")
        assertThat(sandboxAsk.asks).isEmpty()
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
    }

    @Test
    fun `gives the next text of each eligibility reason and starts no sandbox when the leaf is not eligible`() {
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
        admit()

        cases.forEach { case ->
            case.prepare()
            given(store.list(ClaimFilter(open = true, leaf = case.leaf))).willReturn(emptyList())
            val response = controller().makeClaim(
                "Bearer t",
                """{"leaf":${case.leaf},"role":"worker"}""",
                "idempotency-key-${case.leaf}",
            )

            assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY)
            val error = response.body as LeafNotEligibleBody
            assertThat(error.code).isEqualTo("leaf-not-eligible")
            assertThat(error.reason).isEqualTo(case.reason)
            assertThat(error.next).isEqualTo(case.next)
        }
        assertThat(sandboxAsk.asks).isEmpty()
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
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
        admit()
        given(store.storedOutcome("idempotency-key-refused", 11, Role.WORKER, "test-user"))
            .willReturn(ClaimOutcome.Refused(ClaimRefusal.LEAF_ALREADY_CLAIMED))

        val response = controller(port = closedPort).makeClaim("Bearer t", validBody, "idempotency-key-refused")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        verifyNoInteractions(closedPort)
        assertThat(sandboxAsk.asks).isEmpty()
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
            admit()

            val response = controller(port = refusingPort).makeClaim("Bearer t", validBody, "idempotency-key-$code")

            assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
            val error = response.body as ErrorBody
            assertThat(error.code).isEqualTo(code)
            assertThat(error.message).isEqualTo("m")
            assertThat(error.next).isEqualTo(next)
        }
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 502 and stores no refusal when agent-runtime refuses the sandbox ask`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        sandboxAsk.refuse(
            "sandbox-ask-refused",
            "agent-runtime refused the ask.",
            "Fix the cause that agent-runtime names, then send the claim again with a new Idempotency-Key.",
        )

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_GATEWAY)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("sandbox-ask-refused")
        assertThat(error.message).isEqualTo("agent-runtime refused the ask.")
        assertThat(error.next)
            .isEqualTo("Fix the cause that agent-runtime names, then send the claim again with a new Idempotency-Key.")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
    }

    @Test
    fun `answers 503 credential-absent and starts no sandbox or claim when the caller token is absent`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        sandboxAsk.refuse(
            "credential-absent",
            "The agent-runtime token of the Lanes service client is absent (request(lanes): the Lanes service " +
                "projects a ServiceAccount token for the realm platform).",
            "Ask identity-lead for the Lanes service token, then send the claim again with the same Idempotency-Key.",
        )

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("credential-absent")
        assertThat(error.next).contains("identity-lead").contains("same Idempotency-Key")
        assertThat(sandboxAsk.sandboxes).isEmpty()
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
    }

    @Test
    fun `answers 502 and stores nothing when agent-runtime does not answer before the request timeout`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        sandboxAsk.refuse(
            "sandbox-ask-unavailable",
            "Lanes did not reach agent-runtime at http://agent-runtime.test to ask for a sandbox.",
        )

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_GATEWAY)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("sandbox-ask-unavailable")
        verify(store, never()).open(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), any())
        verify(store, never()).openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString())
    }

    @Test
    fun `releases the started sandbox and answers 409 when another claim wins the leaf during the ask`() {
        val realStore = ClaimStore(ClaimsDatabase.migratedJdbc(), { true })
        given(storeProvider.getIfUnique()).willReturn(realStore)
        admit()
        val releasedIds = mutableListOf<String>()
        val racingPort = object : SandboxAskPort {
            override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
                realStore.open(11, "sbx-race", Role.WORKER, "race-key", "other-holder")
                return SandboxAskResult.Done("sbx-1")
            }

            override fun release(sandboxId: String): SandboxReleaseResult {
                releasedIds += sandboxId
                return SandboxReleaseResult.Done
            }
        }

        val response = controller(sandboxAsk = racingPort).makeClaim("Bearer t", validBody, "lost-race-key")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(releasedIds).containsExactly("sbx-1")
    }

    @Test
    fun `logs one line with the sandbox id, the refusal code and the DELETE step when release refuses`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-101", "test-user"))
            .willThrow(ClaimRequestIdReused("stored for another holder"))
        val lines = mutableListOf<String>()
        val refusingAsk = object : SandboxAskPort {
            override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult = SandboxAskResult.Done("sbx-1")

            override fun release(sandboxId: String): SandboxReleaseResult =
                SandboxReleaseResult.Refused(
                    code = "sandbox-release-refused",
                    message = "agent-runtime answered status 500 to DELETE /api/v1/agent-sandboxes/$sandboxId.",
                )
        }

        val response = controller(sandboxAsk = refusingAsk, log = lines::add)
            .makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(lines).hasSize(1)
        assertThat(lines.single())
            .contains("sbx-1")
            .contains("sandbox-release-refused")
            .contains("DELETE /api/v1/agent-sandboxes/sbx-1")
            .contains("Lanes service token")
    }

    @Test
    fun `releases the started sandbox and answers 409 request-id-reused when the key races another holder`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-101", "test-user"))
            .willThrow(ClaimRequestIdReused("stored for another holder"))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(sandboxAsk.released).containsExactly("sbx-1")
    }

    @Test
    fun `rethrows a store exception without releasing the started sandbox when the store fails to open the claim`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-101", "test-user"))
            .willThrow(IllegalStateException("the claim store failed"))

        assertThatThrownBy {
            controller().makeClaim("Bearer t", validBody, "idempotency-key-1")
        }.isInstanceOf(IllegalStateException::class.java)
            .hasMessage("the claim store failed")

        assertThat(sandboxAsk.released).isEmpty()
    }

    @Test
    fun `asks agent-runtime again on a repeated idempotency key after a sandbox refusal`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim(key = "c-102")
        given(store.storedOutcome("idempotency-key-1", 11, Role.WORKER, "test-user")).willReturn(null)
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101", "c-102")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-1", "c-102", "test-user"))
            .willReturn(ClaimOutcome.Done(claim))
        sandboxAsk.refuse("sandbox-starts-off", "agent-runtime starts no sandbox now.")

        val refused = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")
        sandboxAsk.allow()
        val retried = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(refused.statusCode).isEqualTo(HttpStatus.BAD_GATEWAY)
        assertThat(retried.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(retried.body).isEqualTo(claim)
        assertThat(sandboxAsk.asks).hasSize(2)
        assertThat(sandboxAsk.asks.map { it.key })
            .containsExactly(
                "lanes-claim-3829712fcb58d0cb480ac1165468cb888b71eed321a43ad9",
                "lanes-claim-3829712fcb58d0cb480ac1165468cb888b71eed321a43ad9",
            )
    }

    @Test
    fun `sends the same agent-runtime idempotency key on a retry after a refusal`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val claim = claim(key = "c-102")
        given(store.byRequest("idempotency-key-retry")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101", "c-102")
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "idempotency-key-retry", "c-102", "test-user"))
            .willReturn(ClaimOutcome.Done(claim))
        sandboxAsk.refuse("sandbox-starts-off", "agent-runtime starts no sandbox now.")

        val refused = controller().makeClaim("Bearer t", validBody, "idempotency-key-retry")
        sandboxAsk.allow()
        val retried = controller().makeClaim("Bearer t", validBody, "idempotency-key-retry")

        assertThat(refused.statusCode).isEqualTo(HttpStatus.BAD_GATEWAY)
        assertThat(retried.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(sandboxAsk.asks).hasSize(2)
        val firstKey = sandboxAsk.asks.first().key
        val secondKey = sandboxAsk.asks.last().key
        assertThat(secondKey).isEqualTo(firstKey)
        assertThat(firstKey).isEqualTo("lanes-claim-6edbd5b18629cd192a4775a3425cc49d4e83046c470e8c83")
        assertThat(firstKey).hasSize(60)
        assertThat(firstKey).matches("^[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?$")
        assertThat(firstKey).startsWith("lanes-claim-")
    }

    @Test
    fun `derives another ask key for another caller key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest(anyString())).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101", "c-102")
        given(store.openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString()))
            .willReturn(ClaimOutcome.Done(claim()), ClaimOutcome.Done(claim(key = "c-102")))
        val controller = controller()

        controller.makeClaim("Bearer t", validBody, "idempotency-key-1")
        controller.makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(sandboxAsk.asks.map { it.key }).containsExactly(
            "lanes-claim-3829712fcb58d0cb480ac1165468cb888b71eed321a43ad9",
            "lanes-claim-173627d691283d89c15af7e77cf0e944aefb39b2364fe132",
        )
    }

    @Test
    fun `derives another ask key for another body`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest(anyString())).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101", "c-102")
        given(store.openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString()))
            .willReturn(ClaimOutcome.Done(claim()), ClaimOutcome.Done(claim(key = "c-102")))
        val controller = controller()

        controller.makeClaim("Bearer t", validBody, "idempotency-key-retry")
        controller.makeClaim("Bearer t", """{"leaf":11,"role":"envoy"}""", "idempotency-key-retry")

        assertThat(sandboxAsk.asks.map { it.key }).containsExactly(
            "lanes-claim-6edbd5b18629cd192a4775a3425cc49d4e83046c470e8c83",
            "lanes-claim-3d2779b4b6c2896e22e9df7dd3c268ebc603155ab702fe50",
        )
    }

    @Test
    fun `answers 409 with the sandbox-key-conflict code, message and next from the sandbox ask`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.byRequest("idempotency-key-1")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        sandboxAsk.refuse(
            "sandbox-key-conflict",
            "The sandbox of this key has ended.",
            "Send the claim again with a new Idempotency-Key.",
        )

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("sandbox-key-conflict")
        assertThat(error.message).isEqualTo("The sandbox of this key has ended.")
        assertThat(error.next).isEqualTo("Send the claim again with a new Idempotency-Key.")
    }

    @Test
    fun `answers 409 request-id-reused and starts no sandbox when another holder sends the same key`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        given(store.storedOutcome("idempotency-key-1", 11, Role.WORKER, "test-user"))
            .willThrow(ClaimRequestIdReused("stored for another holder"))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("request-id-reused")
        assertThat(sandboxAsk.asks).isEmpty()
        assertThat(sandboxAsk.sandboxes).isEmpty()
    }

    @Test
    fun `answers 409 leaf-already-claimed and returns no claim or sandbox to another holder on the same leaf and role`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val otherClaim = claim().copy(holder = "other-holder")
        given(store.byRequest("idempotency-key-2")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willReturn(listOf(otherClaim))

        val response = controller().makeClaim("Bearer t", validBody, "idempotency-key-2")

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("leaf-already-claimed")
        assertThat(error.next).contains("To try this leaf again after the claim ends, send a new Idempotency-Key")
        assertThat(response.body.toString()).doesNotContain("c-101").doesNotContain("sbx-1")
        assertThat(sandboxAsk.asks).isEmpty()
        verify(store).recordLeafAlreadyClaimed(11, "sbx-1", Role.WORKER, "idempotency-key-2", "test-user", null)
    }

    @Test
    fun `completes two interleaved requests with crossed leaf and key stripes`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val keyForLeafOne = keyWithStripe(2)
        val keyForLeafTwo = keyWithStripe(1)
        assertThat(Math.floorMod(keyForLeafOne.hashCode(), 64)).isEqualTo(2)
        assertThat(Math.floorMod(keyForLeafTwo.hashCode(), 64)).isEqualTo(1)
        port.hold(number = 1, state = IssueState.OPEN, labels = listOf("ready-for-agent"))
        port.hold(number = 2, state = IssueState.OPEN, labels = listOf("ready-for-agent"))
        given(store.list(ClaimFilter(open = true, leaf = 1))).willReturn(emptyList())
        given(store.list(ClaimFilter(open = true, leaf = 2))).willReturn(emptyList())
        given(store.nextClaimKey()).willReturn("c-101")
        given(store.openWithKey(anyInt(), anyString(), any(Role::class.java) ?: Role.WORKER, anyString(), anyString(), anyString()))
            .willAnswer { ClaimOutcome.Done(claim()) }
        val entered = CountDownLatch(2)
        val release = CountDownLatch(1)
        val blockingAsk = object : SandboxAskPort {
            override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
                entered.countDown()
                release.await(5, TimeUnit.SECONDS)
                return SandboxAskResult.Done("sbx-1")
            }
        }
        val controller = controller(sandboxAsk = blockingAsk)
        val statuses = CopyOnWriteArrayList<HttpStatusCode>()
        val first = Thread {
            statuses.add(controller.makeClaim("Bearer t", """{"leaf":1,"role":"worker"}""", keyForLeafOne).statusCode)
        }.apply { isDaemon = true }
        val second = Thread {
            statuses.add(controller.makeClaim("Bearer t", """{"leaf":2,"role":"worker"}""", keyForLeafTwo).statusCode)
        }.apply { isDaemon = true }
        try {
            first.start()
            second.start()
            assertThat(entered.await(3, TimeUnit.SECONDS)).isTrue()
        } finally {
            release.countDown()
            first.join(3000)
            second.join(3000)
        }
        assertThat(first.isAlive).isFalse()
        assertThat(second.isAlive).isFalse()
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.CREATED)
    }

    @Test
    fun `asks agent-runtime one time only when two claims on the same leaf run at the same time`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val opened = CopyOnWriteArrayList<Claim>()
        val claim = claim()
        val askCount = AtomicInteger()
        val enterAsk = CountDownLatch(1)
        val releaseAsk = CountDownLatch(1)
        val blockingAsk = object : SandboxAskPort {
            override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
                askCount.incrementAndGet()
                enterAsk.countDown()
                releaseAsk.await(5, TimeUnit.SECONDS)
                return SandboxAskResult.Done("sbx-1")
            }
        }
        given(store.storedOutcome("key-a", 11, Role.WORKER, "test-user")).willReturn(null)
        given(store.storedOutcome("key-b", 11, Role.WORKER, "test-user")).willReturn(null)
        given(store.byRequest("key-a")).willReturn(null)
        given(store.byRequest("key-b")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willAnswer { opened.toList() }
        given(store.nextClaimKey()).willAnswer { "c-101" }
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "key-a", "c-101", "test-user")).willAnswer {
            opened.add(claim)
            ClaimOutcome.Done(claim)
        }
        given(store.open(11, "sbx-1", Role.WORKER, "key-b", "test-user")).willAnswer {
            ClaimOutcome.Done(opened.first())
        }
        val controller = controller(sandboxAsk = blockingAsk)
        val statuses = CopyOnWriteArrayList<HttpStatusCode>()
        val first = Thread { statuses.add(controller.makeClaim("Bearer t", validBody, "key-a").statusCode) }
        val second = Thread { statuses.add(controller.makeClaim("Bearer t", validBody, "key-b").statusCode) }
        try {
            first.start()
            assertThat(enterAsk.await(5, TimeUnit.SECONDS)).isTrue()
            second.start()
            Thread.sleep(200)
            assertThat(askCount.get())
                .describedAs("the second claim must wait until the first claim has asked and stored its claim")
                .isEqualTo(1)
        } finally {
            releaseAsk.countDown()
            first.join()
            second.join()
        }

        assertThat(askCount.get()).isEqualTo(1)
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.OK)
        assertThat(opened).hasSize(1)
    }

    @Test
    fun `asks agent-runtime one time only when two requests with the same idempotency key run at the same time`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()
        val opened = CopyOnWriteArrayList<Claim>()
        val claim = claim()
        val askCount = AtomicInteger()
        val enterAsk = CountDownLatch(1)
        val releaseAsk = CountDownLatch(1)
        val blockingAsk = object : SandboxAskPort {
            override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
                askCount.incrementAndGet()
                enterAsk.countDown()
                releaseAsk.await(5, TimeUnit.SECONDS)
                return SandboxAskResult.Done("sbx-1")
            }
        }
        given(store.storedOutcome("key-same", 11, Role.WORKER, "test-user")).willAnswer {
            if (opened.isEmpty()) null else ClaimOutcome.Done(opened.first())
        }
        given(store.byRequest("key-same")).willReturn(null)
        given(store.list(ClaimFilter(open = true, leaf = 11))).willAnswer { opened.toList() }
        given(store.nextClaimKey()).willAnswer { "c-101" }
        given(store.openWithKey(11, "sbx-1", Role.WORKER, "key-same", "c-101", "test-user")).willAnswer {
            opened.add(claim)
            ClaimOutcome.Done(claim)
        }
        val controller = controller(sandboxAsk = blockingAsk)
        val statuses = CopyOnWriteArrayList<HttpStatusCode>()
        val first = Thread { statuses.add(controller.makeClaim("Bearer t", validBody, "key-same").statusCode) }
        val second = Thread { statuses.add(controller.makeClaim("Bearer t", validBody, "key-same").statusCode) }
        try {
            first.start()
            assertThat(enterAsk.await(5, TimeUnit.SECONDS)).isTrue()
            second.start()
            Thread.sleep(200)
            assertThat(askCount.get())
                .describedAs("the second request must wait until the first request has asked and stored its claim")
                .isEqualTo(1)
        } finally {
            releaseAsk.countDown()
            first.join()
            second.join()
        }

        assertThat(askCount.get()).isEqualTo(1)
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.OK)
        assertThat(opened).hasSize(1)
    }

    @Test
    fun `returns 400 when the body has no leaf`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()

        val response = controller().makeClaim("Bearer t", """{"role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 400 when the body has no role`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()

        val response = controller().makeClaim("Bearer t", """{"leaf":11}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 400 when the idempotency key is missing`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()

        val response = controller().makeClaim("Bearer t", validBody, null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    @Test
    fun `returns 400 when the leaf is less than 1`() {
        given(storeProvider.getIfUnique()).willReturn(store)
        admit()

        val response = controller().makeClaim("Bearer t", """{"leaf":0,"role":"worker"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        val error = response.body as ErrorBody
        assertThat(error.code).isEqualTo("bad-request")
        verifyNoInteractions(store)
        assertThat(sandboxAsk.asks).isEmpty()
    }

    private data class EligibilityCase(
        val leaf: Int,
        val reason: String,
        val next: String,
        val prepare: () -> Unit,
    )

    private fun claim(role: Role = Role.WORKER, key: String = "c-101") =
        Claim(
            key = key,
            leaf = 11,
            sandbox = "sbx-1",
            role = role,
            startedAt = Instant.parse("2026-01-01T00:00:00Z"),
            endedAt = null,
            endReason = null,
            holder = "test-user",
        )

    private fun admit() {
        given(gate.check("Bearer t", "make-claim")).willReturn(GateVerdict.Admitted("test-user"))
    }

    private fun keyWithStripe(stripe: Int): String =
        generateSequence(0) { it + 1 }.map { "stripe-key-$it" }
            .first { Math.floorMod(it.hashCode(), 64) == stripe }
}
