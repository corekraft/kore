package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.redaction.refusal
import java.net.InetSocketAddress
import java.net.http.HttpClient
import java.time.Duration
import java.util.concurrent.Executors
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class GitHubAdapterTest {
    private val credential = FakeCredential.value
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-claims" }

    private fun adapter(stub: GitHubStub, flagSource: FlagSource = flagOn) =
        GitHubAdapter(stub.baseUrl, "corekraft/kore", credential, flagSource)

    @Test
    fun `reads the open blockers and the sub-issue count that GitHub holds for an issue`() {
        GitHubStub().use { stub ->
            val result = adapter(stub).issue(12)

            assertThat(result)
                .isEqualTo(
                    GitHubResult.Done(
                        IssueView(
                            number = 12,
                            state = IssueState.OPEN,
                            labels = emptyList(),
                            assignees = listOf("alice"),
                            subIssueCount = 2,
                            openBlockers = listOf(11),
                        ),
                    ),
                )
        }
    }

    @Test
    fun `refuses github-unavailable when GitHub hides the blockers of an issue it holds`() {
        GitHubStub().use { stub ->
            val result = adapter(stub).issue(13)

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses too-many-blockers when the blocker list fills one page`() {
        GitHubStub().use { stub ->
            val result = adapter(stub).issue(14)

            assertThat((result as GitHubResult.Refused).code).isEqualTo("too-many-blockers")
        }
    }

    @Test
    fun `reads the parent that GitHub holds for an issue`() {
        GitHubStub().use { stub ->
            assertThat(adapter(stub).parent(12)).isEqualTo(GitHubResult.Done<Int?>(7447))
        }
    }

    @Test
    fun `refuses issue 11 with the code issue-not-found when GitHub answers 404`() {
        GitHubStub(StubMode.EVERY_ISSUE_NOT_FOUND).use { stub ->
            val result = adapter(stub).issue(11)

            val refusal = result as GitHubResult.Refused
            assertThat(refusal.code).isEqualTo("issue-not-found")
            assertThat(refusal.message).contains("corekraft/kore")
        }
    }

    @Test
    fun `gives github-unavailable with a message that holds no credential when GitHub answers 500`() {
        GitHubStub(StubMode.EVERY_REQUEST_SERVER_ERROR).use { stub ->
            val result = adapter(stub).issue(11)

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).contains("500").doesNotContain(credential)
            assertThat(refusal(refused.message)).isNull()
        }
    }

    @Test
    fun `sends the credential only in the bearer header of each request`() {
        GitHubStub().use { stub ->
            adapter(stub).issue(11)

            assertThat(stub.requests).isNotEmpty()
            stub.requests.forEach { request ->
                assertThat(request.authorization).isEqualTo("Bearer $credential")
                assertThat(request.path).doesNotContain(credential)
            }
        }
    }

    @Test
    fun `refuses github-unavailable when GitHub does not answer within the request timeout`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            try {
                Thread.sleep(NEVER_ANSWER_MILLIS)
            } catch (_: InterruptedException) {
            } finally {
                exchange.close()
            }
        }
        server.executor = Executors.newSingleThreadExecutor { task -> Thread(task).apply { isDaemon = true } }
        server.start()
        try {
            val port =
                GitHubAdapter(
                    baseUrl = "http://127.0.0.1:${server.address.port}",
                    repository = "corekraft/kore",
                    credential = credential,
                    flagSource = flagOn,
                    client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build(),
                    requestTimeout = SHORT_REQUEST_TIMEOUT,
                )

            val result = port.issue(11)

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `refuses not-enabled and makes no request to GitHub while lanes-claims is off`() {
        GitHubStub().use { stub ->
            val flagOff: FlagSource = { false }

            val read = adapter(stub, flagOff).issue(11) as GitHubResult.Refused
            val parent = adapter(stub, flagOff).parent(11) as GitHubResult.Refused

            assertThat(read.code).isEqualTo("not-enabled")
            assertThat(parent.code).isEqualTo("not-enabled")
            assertThat(stub.requests).isEmpty()
        }
    }

    @Test
    fun `throws not-enabled for each write function and makes no request to GitHub`() {
        GitHubStub().use { stub ->
            val port = adapter(stub)
            val writes: List<() -> Unit> =
                listOf(
                    { port.comment(11, "x") },
                    { port.setAssignee(11, "alice") },
                    { port.clearAssignee(11) },
                    { port.closePullRequest(11) },
                )

            writes.forEach { write ->
                assertThatThrownBy { write() }
                    .isInstanceOfSatisfying(NotEnabledException::class.java) { failure ->
                        assertThat(failure.code).isEqualTo("not-enabled")
                    }
            }
            assertThat(stub.requests).isEmpty()
        }
    }

    private companion object {
        const val NEVER_ANSWER_MILLIS = 5_000L
        val SHORT_REQUEST_TIMEOUT: Duration = Duration.ofMillis(200)
    }
}
