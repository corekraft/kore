package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

enum class StubMode { ANSWERS_FROM_ROUTES, EVERY_ISSUE_NOT_FOUND, EVERY_REQUEST_SERVER_ERROR }

interface GitHubTestServer : AutoCloseable {
    val baseUrl: String
    val requests: List<GitHubStub.Request>
}

class GitHubStub(private val mode: StubMode = StubMode.ANSWERS_FROM_ROUTES) : GitHubTestServer {
    data class Request(val method: String, val path: String, val authorization: String?)

    private val received = mutableListOf<Request>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<Request>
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

class GitHubStubForPullRequests : GitHubTestServer {
    private data class Request(val method: String, val path: String, val authorization: String?)

    private val received = mutableListOf<Request>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.query ?: ""
            synchronized(received) {
                received += Request(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"))
            }
            val (status, body) = answer(path, query)
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path == "/graphql" -> handleGraphQL()
            path == "/repos/corekraft/kore/pulls" && query.contains("page=2") -> 200 to "[]"
            path == "/repos/corekraft/kore/pulls" -> 200 to pullsResponse()
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleGraphQL(): Pair<Int, String> {
        return 200 to """{"data":{"repository":{"pullRequests":{"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","labels":{"nodes":[{"name":"product-alpha"}]}},{"number":12,"title":"Show the weights","url":"https://github.com/corekraft/kore/issues/12","labels":{"nodes":[{"name":"product-beta"}]}}]}},{"number":31,"title":"Write the docs","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"nodes":[]}}]}}}}"""
    }

    private fun pullsResponse(): String =
        """[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30"},{"number":31,"title":"Write the docs","url":"https://github.com/corekraft/kore/pull/31"}]"""

    override fun close() = server.stop(0)
}

class GitHubStubForPullRequestsWithPagination : GitHubTestServer {
    private data class Request(val method: String, val path: String, val authorization: String?)

    private val received = mutableListOf<Request>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.query ?: ""
            synchronized(received) {
                received += Request(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"))
            }
            val (status, body) = answer(path, query)
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path == "/graphql" -> handleGraphQL()
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleGraphQL(): Pair<Int, String> {
        return 200 to """{"data":{"repository":{"pullRequests":{"nodes":[{"number":30,"title":"PR 30","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"nodes":[]}},{"number":31,"title":"PR 31","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"nodes":[]}},{"number":32,"title":"PR 32","url":"https://github.com/corekraft/kore/pull/32","closingIssuesReferences":{"nodes":[]}}]}}}}"""
    }

    override fun close() = server.stop(0)
}
