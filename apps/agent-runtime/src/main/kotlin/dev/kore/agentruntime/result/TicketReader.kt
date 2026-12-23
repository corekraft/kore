package dev.kore.agentruntime.result

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class TrustedAccounts(private val ownerLogin: String) {
    fun trusts(
        login: String,
        type: String,
    ): Boolean =
        login.isNotEmpty() &&
            ((type == "User" && login == ownerLogin) || (type == "Bot" && login in APP_LOGINS))

    companion object {
        val APP_LOGINS =
            setOf("kore-writer[bot]", "kore-reviewer[bot]", "kore-judge[bot]", "kore-orchestrator[bot]")
    }
}

enum class TicketRefusal(val nextStep: String) {
    TICKET_NOT_OPEN("Send the number of an open ticket, not of a pull request."),
    TICKET_OF_ANOTHER_PRODUCT("Send a ticket that has the product label of this agent sandbox."),
    TICKET_FROM_UNKNOWN_ACCOUNT("Ask the owner to file the ticket again from a trusted account."),
    TICKET_NOT_READ("GitHub did not give the ticket, so no work starts. Wait some minutes, then send the number again."),
}

sealed interface TicketRead {
    data class Ticket(
        val number: Int,
        val title: String,
        val body: String,
        val comments: List<String>,
    ) : TicketRead

    data class Refused(val refusal: TicketRefusal) : TicketRead
}

class TicketReader(
    private val github: GitHubTransport,
    private val trusted: TrustedAccounts,
) {
    fun read(
        number: Int,
        product: String,
    ): TicketRead {
        val path = "/repos/corekraft/kore/issues/$number"
        val response = github.send("GET", path, null)
        if (response.status == NOT_FOUND) return TicketRead.Refused(TicketRefusal.TICKET_NOT_OPEN)
        if (response.status != OK) return TicketRead.Refused(TicketRefusal.TICKET_NOT_READ)
        val issue = mapper.readTree(response.body)
        val refusal = refusalOf(issue, product)
        if (refusal != null) return TicketRead.Refused(refusal)
        val comments = comments(path) ?: return TicketRead.Refused(TicketRefusal.TICKET_NOT_READ)
        return TicketRead.Ticket(number, text(issue, "title"), text(issue, "body"), comments)
    }

    private fun refusalOf(
        issue: JsonNode,
        product: String,
    ): TicketRefusal? =
        when {
            issue.has("pull_request") || text(issue, "state") != "open" -> TicketRefusal.TICKET_NOT_OPEN
            issue.path("labels").values().none { text(it, "name") == "product-$product" } ->
                TicketRefusal.TICKET_OF_ANOTHER_PRODUCT
            !isTrusted(issue) -> TicketRefusal.TICKET_FROM_UNKNOWN_ACCOUNT
            else -> null
        }

    private fun comments(issuePath: String): List<String>? {
        val bodies = mutableListOf<String>()
        var page = 1
        do {
            val response = github.send("GET", "$issuePath/comments?per_page=$PAGE_SIZE&page=$page", null)
            if (response.status != OK) return null
            val comments = mapper.readTree(response.body).values()
            bodies += comments.filter(::isTrusted).map { text(it, "body") }
            page++
        } while (comments.size == PAGE_SIZE)
        return bodies
    }

    private fun isTrusted(entry: JsonNode): Boolean =
        trusted.trusts(text(entry.path("user"), "login"), text(entry.path("user"), "type"))

    private fun text(
        node: JsonNode,
        field: String,
    ): String = node.path(field).let { if (it.isString) it.asString() else "" }

    private companion object {
        const val OK = 200
        const val NOT_FOUND = 404
        const val PAGE_SIZE = 100
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
