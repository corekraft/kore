package dev.kore.lanes.github

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class LinkedIssuesControllerTest {
    private val port = mock(GitHubPort::class.java)
    private val gate = mock(BearerGate::class.java)
    private val controller = LinkedIssuesController(port, gate) { it == "lanes-claims" }

    private fun pullRequest(number: Int, title: String, issues: List<LinkedIssue>) =
        PullRequestView(number, title, "https://github.com/corekraft/kore/pull/$number", issues)

    private fun issue(number: Int, labels: List<String>) =
        LinkedIssue(number, "Issue $number", "https://github.com/corekraft/kore/issues/$number", labels)

    @Test
    fun `answers 404 and asks neither the gate nor the port while the flag lanes-claims is off`() {
        val off = LinkedIssuesController(port, gate) { false }

        val response = off.list("alpha", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, port)
    }

    @Test
    fun `answers the refusal of the gate and asks the port nothing`() {
        val error = ErrorBody(code = "unauthorized", message = "m", next = "n")
        given(gate.check(null, "read")).willReturn(GateVerdict.Refused(HttpStatus.UNAUTHORIZED, error))

        val response = controller.list("alpha", null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNAUTHORIZED)
        assertThat(response.body).isEqualTo(error)
        verifyNoInteractions(port)
    }

    @Test
    fun `answers the pull requests that link an issue with the product label, with that issue only`() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(port.openPullRequests()).willReturn(
            GitHubResult.Done(
                listOf(
                    pullRequest(30, "Link the issues", listOf(issue(11, listOf("product-alpha")), issue(12, listOf("product-beta")))),
                    pullRequest(31, "Write the docs", listOf(issue(13, listOf("product-beta")))),
                ),
            ),
        )

        val response = controller.list("alpha", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        val answer = response.body as LinkedIssuesAnswer
        assertThat(answer.pullRequests.map { it.number }).containsExactly(30)
        assertThat(answer.pullRequests.single().issues.map { it.number }).containsExactly(11)
    }

    @Test
    fun `answers 503 with the refusal code of the port when the port cannot read the pull requests`() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(port.openPullRequests()).willReturn(GitHubResult.Refused("not-enabled", "The adapter reads no pull requests yet."))

        val response = controller.list(null, "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        val body = response.body as ErrorBody
        assertThat(body.code).isEqualTo("not-enabled")
        assertThat(body.message).isEqualTo("The adapter reads no pull requests yet.")
    }

    @Test
    fun `tells the caller to set the credential when the port reports credential-absent`() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(port.openPullRequests()).willReturn(GitHubResult.Refused("credential-absent", "The credential is absent."))

        val response = controller.list(null, "Bearer t")

        val body = response.body as ErrorBody
        assertThat(body.next).contains("credential").contains("restart")
    }
}
