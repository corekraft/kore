package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

enum class StubMode { ANSWERS_FROM_ROUTES, EVERY_ISSUE_NOT_FOUND, EVERY_REQUEST_SERVER_ERROR }

class GitHubStub(private val mode: StubMode = StubMode.ANSWERS_FROM_ROUTES) : AutoCloseable {
    data class Request(val method: String, val path: String, val authorization: String?)

    private val received = mutableListOf<Request>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    val requests: List<Request>
        get() = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            synchronized(received) {
                received += Request(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"))
            }
            val (status, body) = answer(path)
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String): Pair<Int, String> =
        when (mode) {
            StubMode.EVERY_REQUEST_SERVER_ERROR -> 500 to """{"message":"Server Error"}"""
            StubMode.EVERY_ISSUE_NOT_FOUND -> NOT_FOUND
            StubMode.ANSWERS_FROM_ROUTES -> ROUTES[path]?.let { 200 to it } ?: NOT_FOUND
        }

    override fun close() = server.stop(0)

    private companion object {
        val NOT_FOUND = 404 to """{"message":"Not Found"}"""
        const val ISSUES = "/repos/corekraft/kore/issues"
        val ROUTES =
            mapOf(
                "$ISSUES/11" to
                    """{"number":11,"state":"open","labels":[{"name":"ready-for-agent"}],"assignees":[],"sub_issues_summary":{"total":0}}""",
                "$ISSUES/11/dependencies/blocked_by" to "[]",
                "$ISSUES/12" to
                    """{"number":12,"state":"open","labels":[],"assignees":[{"login":"alice"}],"sub_issues_summary":{"total":2}}""",
                "$ISSUES/12/dependencies/blocked_by" to
                    """[{"number":11,"state":"open"},{"number":10,"state":"closed"}]""",
                "$ISSUES/12/parent" to """{"number":7447,"state":"open"}""",
                "$ISSUES/13" to openIssue(13),
                "$ISSUES/14" to openIssue(14),
                "$ISSUES/14/dependencies/blocked_by" to
                    (1..100).joinToString(",", "[", "]") { """{"number":$it,"state":"open"}""" },
            )

        fun openIssue(number: Int): String =
            """{"number":$number,"state":"open","labels":[],"assignees":[],"sub_issues_summary":{"total":0}}"""
    }
}
