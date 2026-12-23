package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path

class TicketReaderTest {
    private val sent = mutableListOf<String>()
    private val answers = ArrayDeque<GitHubResponse>()

    private val reader =
        TicketReader(
            { method, path, body ->
                sent += listOfNotNull(method, path, body?.let { String(it) }).joinToString(" ")
                answers.removeFirst()
            },
            TrustedAccounts("the-owner"),
        )

    private fun answer(
        body: String,
        status: Int = 200,
    ) = answers.add(GitHubResponse(status, body.toByteArray()))

    private fun by(
        login: String,
        type: String,
        text: String,
    ) = """{"body":"$text","user":{"login":"$login","type":"$type"}}"""

    private fun issue(
        state: String = "open",
        label: String = "product-agent-runtime",
        login: String = "the-owner",
        extra: String = "",
    ) = """{"title":"a title","body":"the body","state":"$state","labels":[{"name":"$label"}],""" +
        """"user":{"login":"$login","type":"User"}$extra}"""

    private fun read() = reader.read(8519, "agent-runtime")

    private fun refused(refusal: TicketRefusal) = TicketRead.Refused(refusal)

    @Test
    fun `reads an open ticket of the lane with the comments of trusted accounts only`() {
        answer(issue())
        answer(
            listOf(
                by("the-owner", "User", "from the owner"),
                by("stranger", "User", "from a stranger"),
                by("kore-judge[bot]", "Bot", "from the judge"),
                by("other[bot]", "Bot", "from another app"),
                by("kore-judge[bot]", "User", "a user with an app name"),
                """{"body":"from a deleted account","user":null}""",
            ).joinToString(",", "[", "]"),
        )

        assertEquals(
            TicketRead.Ticket(8519, "a title", "the body", listOf("from the owner", "from the judge")),
            read(),
        )
        assertEquals(
            listOf(
                "GET /repos/corekraft/kore/issues/8519",
                "GET /repos/corekraft/kore/issues/8519/comments?per_page=100&page=1",
            ),
            sent,
        )
    }

    @Test
    fun `reads each page of comments`() {
        answer(issue())
        answer(List(100) { by("the-owner", "User", "c$it") }.joinToString(",", "[", "]"))
        answer("[${by("the-owner", "User", "last")}]")

        assertEquals(101, (read() as TicketRead.Ticket).comments.size)
    }

    @Test
    fun `starts no work for a ticket that is closed, of another product or from an unknown account`() {
        answer(issue(state = "closed"))
        answer(issue(label = "product-secrets"))
        answer(issue(login = "stranger"))
        answer(issue(extra = ""","pull_request":{}"""))

        assertEquals(refused(TicketRefusal.TICKET_NOT_OPEN), read())
        assertEquals(refused(TicketRefusal.TICKET_OF_ANOTHER_PRODUCT), read())
        assertEquals(refused(TicketRefusal.TICKET_FROM_UNKNOWN_ACCOUNT), read())
        assertEquals(refused(TicketRefusal.TICKET_NOT_OPEN), read())
        assertEquals(4, sent.size)
    }

    @Test
    fun `starts no work when GitHub limits the rate or answers with an error`() {
        answer("{}", 403)
        answer("{}", 429)
        answer("{}", 500)
        answer(issue())
        answer("{}", 403)

        repeat(4) { assertEquals(refused(TicketRefusal.TICKET_NOT_READ), read()) }
    }

    @Test
    fun `starts no work for a number that no ticket has`() {
        answer("{}", 404)

        assertEquals(refused(TicketRefusal.TICKET_NOT_OPEN), read())
    }

    @Test
    fun `tells the next step with each refusal`() {
        TicketRefusal.entries.forEach {
            assertEquals(true, it.nextStep.isNotBlank(), it.name)
        }
        assertEquals(
            "GitHub did not give the ticket, so no work starts. Wait some minutes, then send the number again.",
            TicketRefusal.TICKET_NOT_READ.nextStep,
        )
    }

    @Test
    fun `trusts the same app accounts as the harness`() {
        val list =
            Files
                .readString(Path.of("../../tools/harness/src/marker-author/known-accounts.ts"))
                .substringAfter("KNOWN_APP_LOGINS: readonly string[] = [")
                .substringBefore("];")
        val names = Regex("\"([^\"]+)\"").findAll(list).map { it.groupValues[1] }.toSet()

        assertEquals(names, TrustedAccounts.APP_LOGINS)
    }

    @Test
    fun `trusts no user when no owner is set`() {
        val nobody = TrustedAccounts("")

        assertEquals(false, nobody.trusts("", "User"))
        assertEquals(false, nobody.trusts("the-owner", "User"))
    }
}
