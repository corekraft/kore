package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.GitHubResponse
import dev.kore.agentruntime.result.GitHubTransport
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.IOException

private const val SHA = "0123456789abcdef0123456789abcdef01234567"
private const val TOP = "kore-main"
private const val OWNER = "made-up-login"

private fun issue(
    state: String = "open",
    extra: String = "",
    login: String = "made-up-login",
    type: String = "User",
) = """{"state":"$state","title":"Add a note","body":"Write the note.","user":{"login":"$login","type":"$type"}$extra}"""

private fun apiAnswer(
    path: String,
    issue: String,
    issueStatus: Int,
): GitHubResponse =
    when (path) {
        "/repos/corekraft/kore/issues/7" -> GitHubResponse(issueStatus, issue.toByteArray())
        "/repos/corekraft/kore/commits/main" -> GitHubResponse(200, """{"sha":"$SHA"}""".toByteArray())
        else -> GitHubResponse(404, ByteArray(0))
    }

class GitHubTicketSourcesRetryTest {
    @Test
    fun `when a transport failure has retry false, read throws SourceUnreadable with retry false and over-limit message`() {
        val failureMessage = "Connection timeout"
        val sources = GitHubTicketSources(
            GitHubTransport { _, path, _ -> apiAnswer(path, issue(), 200) },
            GitHubTransport { _, _, _ ->
                GitHubResponse(0, ByteArray(0), IOException(failureMessage), retry = false)
            },
            OWNER,
        )

        val thrown = assertThrows(SourceUnreadable::class.java) { sources.read(7) }

        assertFalse(thrown.retry)
        assertEquals("The answer of GitHub is over the limit of the service. The owner of agent-runtime raises the limit, then start the work again.", thrown.message)
    }

    @Test
    fun `when a transport failure has retry true, read throws SourceUnreadable with retry true and failure message`() {
        val failureMessage = "Network error occurred"
        val sources = GitHubTicketSources(
            GitHubTransport { _, path, _ -> apiAnswer(path, issue(), 200) },
            GitHubTransport { _, _, _ ->
                GitHubResponse(0, ByteArray(0), IOException(failureMessage), retry = true)
            },
            OWNER,
        )

        val thrown = assertThrows(SourceUnreadable::class.java) { sources.read(7) }

        assertTrue(thrown.retry)
        assertEquals(failureMessage, thrown.message)
    }
}
