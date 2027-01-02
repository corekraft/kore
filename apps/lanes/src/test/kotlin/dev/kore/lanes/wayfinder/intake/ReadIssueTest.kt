package dev.kore.lanes.wayfinder.intake

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.github.IssueView
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class ReadIssueTest {
    private val port = mock(GitHubPort::class.java)
    private val gate = mock(BearerGate::class.java)
    private val reader = mock(ReadIssue::class.java)
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-wayfinder" }
    private val flagsOn: FlagSource = { flagName -> flagName == "lanes-wayfinder" || flagName == "lanes-claims" }

    @Test
    fun `an issue gives the login of its author`() {
        given(port.issue(7)).willReturn(GitHubResult.Done(issueView(authorLogin = "junners")))

        val result = ReadIssue(port).read(7)

        assertThat(result).isEqualTo(
            GitHubResult.Done(
                IntakeIssue(
                    number = 7,
                    title = "Read one issue",
                    text = "Test issue 7.",
                    authorLogin = "junners",
                    authorType = "User",
                ),
            ),
        )
    }

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off, even for a number that is not one`() {
        val controller = ReadIssueController(gate, { false }, reader)

        val response = controller.read("abc", "Bearer any-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, reader)
    }

    @Test
    fun `passes on the refusal of the gate, with no read of GitHub`() {
        val refusal = GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "No read scope.", "Use a token with the read scope."))
        given(gate.check("Bearer make-claim-only", "read")).willReturn(refusal)

        val response = ReadIssueController(gate, flagOn, reader).read("7", "Bearer make-claim-only")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(refusal.error)
        verifyNoInteractions(reader)
    }

    @Test
    fun `answers 400 with the code bad-request and a next step when the issue is not a number`() {
        given(gate.check("Bearer read-token", "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = ReadIssueController(gate, flagsOn, reader).read("abc", "Bearer read-token")

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.message).contains("abc")
        assertThat(error.next).contains("/wayfinder/intake/1")
        verifyNoInteractions(reader)
    }

    @Test
    fun `answers 503 with the code not-enabled and calls no reader while the lanes-claims flag is off`() {
        given(gate.check("Bearer read-token", "read")).willReturn(GateVerdict.Admitted("caller"))

        val response = ReadIssueController(gate, flagOn, reader).read("7", "Bearer read-token")

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(error.code).isEqualTo("not-enabled")
        assertThat(error.message).contains("lanes-claims")
        verifyNoInteractions(reader)
    }

    @Test
    fun `answers 200 with the title, text, author login and account type when the gate admits the call`() {
        given(gate.check("Bearer read-token", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(reader.read(7)).willReturn(
            GitHubResult.Done(
                IntakeIssue(number = 7, title = "Read one issue", text = "Test issue 7.", authorLogin = "junners", authorType = "User"),
            ),
        )

        val response = ReadIssueController(gate, flagsOn, reader).read("7", "Bearer read-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(
            IntakeIssue(number = 7, title = "Read one issue", text = "Test issue 7.", authorLogin = "junners", authorType = "User"),
        )
    }

    @Test
    fun `answers 404 with a next step that names the issue number when GitHub holds no such issue`() {
        given(gate.check("Bearer read-token", "read")).willReturn(GateVerdict.Admitted("caller"))
        given(reader.read(99)).willReturn(GitHubResult.Refused("issue-not-found", "GitHub has no issue 99.", 99))

        val response = ReadIssueController(gate, flagsOn, reader).read("99", "Bearer read-token")

        val error = response.body as ErrorBody
        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.next).contains("issue 99")
    }

    private fun issueView(authorLogin: String?) =
        IssueView(
            number = 7,
            state = IssueState.OPEN,
            labels = emptyList(),
            assignees = emptyList(),
            subIssueCount = 0,
            openBlockers = emptyList(),
            title = "Read one issue",
            text = "Test issue 7.",
            authorLogin = authorLogin,
            authorType = "User",
        )
}
