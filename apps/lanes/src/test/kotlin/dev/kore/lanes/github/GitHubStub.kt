package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

enum class StubMode { ANSWERS_FROM_ROUTES, EVERY_ISSUE_NOT_FOUND, EVERY_REQUEST_SERVER_ERROR }

interface GitHubTestServer : AutoCloseable {
    val baseUrl: String
    val requests: List<GitHubStub.Request>
}

data class TestRequest(val method: String, val path: String, val authorization: String?, val body: String = "")

class GitHubStub(private val mode: StubMode = StubMode.ANSWERS_FROM_ROUTES) : GitHubTestServer {
    data class Request(val method: String, val path: String, val authorization: String?)

    private val received = mutableListOf<TestRequest>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, body)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, body: String = ""): Pair<Int, String> =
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
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, body)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, body: String): Pair<Int, String> {
        return when {
            path == "/graphql" -> handleGraphQL(body)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleGraphQL(body: String): Pair<Int, String> {
        return try {
            if (body.isEmpty()) return 400 to """{"errors":[{"message":"Bad Request"}]}"""
            val mapper = tools.jackson.databind.json.JsonMapper.builder().build()
            val bodyMap = mapper.readValue(body, Map::class.java) as? Map<*, *> ?: return 400 to """{"errors":[{"message":"Bad Request"}]}"""
            val query = bodyMap["query"] as? String ?: return 400 to """{"errors":[{"message":"Bad Request"}]}"""

            val firstMatches = Regex("""first:\s*(\d+)""").findAll(query).map { it.groupValues[1].toInt() }.toList()
            if (firstMatches.size < 3) return 400 to """{"errors":[{"message":"Invalid query"}]}"""
            val prsCount = firstMatches[0]
            val issuesCount = firstMatches[1]
            val labelsCount = firstMatches[2]
            if (issuesCount > 20 || labelsCount > 50) {
                return 200 to """{"errors":[{"type":"MAX_NODE_LIMIT_EXCEEDED","message":"Node limit exceeded"}]}"""
            }
            val nodeCount = prsCount + (prsCount * issuesCount) + (prsCount * issuesCount * labelsCount)
            if (nodeCount > 500000) {
                return 200 to """{"errors":[{"type":"MAX_NODE_LIMIT_EXCEEDED","message":"Node limit exceeded"}]}"""
            }

            200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-alpha"}]}},{"number":12,"title":"Show the weights","url":"https://github.com/corekraft/kore/issues/12","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-beta"}]}}]}},{"number":31,"title":"Write the docs","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}]}}}}"""
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForPullRequestsWithPagination : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, body)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, body: String): Pair<Int, String> {
        return when {
            path == "/graphql" -> handleGraphQL(body)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleGraphQL(body: String): Pair<Int, String> {
        return try {
            if (body.isEmpty()) return 400 to """{"errors":[{"message":"Bad Request"}]}"""
            val cursorMatch = body.substringAfter("\"after\"").take(50)
            val hasSecondCursor = cursorMatch.contains("cursor2")
            if (hasSecondCursor) {
                200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":32,"title":"PR 32","url":"https://github.com/corekraft/kore/pull/32","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}]}}}}"""
            } else {
                200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":true,"endCursor":"cursor2"},"nodes":[{"number":30,"title":"PR 30","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}},{"number":31,"title":"PR 31","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}]}}}}"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithGraphQLError : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"errors":[{"message":"Server error"}]}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithMissingRepository : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":null}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithCutIssuesList : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":true,"endCursor":"cursor1"},"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-alpha"}]}}]}},{"number":31,"title":"Write the docs","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":12,"title":"Show the weights","url":"https://github.com/corekraft/kore/issues/12","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-beta"}]}}]}}]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithCutLabelsList : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":true,"endCursor":"labelCursor1"},"nodes":[{"name":"product-alpha"}]}}]}},{"number":31,"title":"Write the docs","url":"https://github.com/corekraft/kore/pull/31","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":12,"title":"Show the weights","url":"https://github.com/corekraft/kore/issues/12","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-beta"}]}}]}}]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithForeignLinkedIssue : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-alpha"}]}},{"number":12,"title":"Show the weights","url":"https://github.com/other/repo/issues/12","repository":{"nameWithOwner":"other/repo"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-beta"}]}}]}}]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithLinkedIssueWithoutRepository : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"Link the issues","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":11,"title":"Make the claim","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"},"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-alpha"}]}},{"number":12,"title":"Show the weights","url":"https://github.com/corekraft/kore/issues/12","repository":null,"labels":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"name":"product-beta"}]}}]}}]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithNodeLimitExceeded : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"errors":[{"message":"Something went wrong while executing your query. This may be the result of a timeout, or a request which is too expensive to execute. Feel free to include how long you felt the request took to complete so we can prioritize tuning our query complexity analysis work. MAX_NODE_LIMIT_EXCEEDED"}]}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithInvalidNodesType : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"nodes":"not an array"}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithMissingCursor : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":true,"endCursor":null},"nodes":[]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithAbsentPageInfo : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"nodes":[]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithAbsentLabels : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":30,"title":"PR","url":"https://github.com/corekraft/kore/pull/30","closingIssuesReferences":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[{"number":11,"title":"Issue","url":"https://github.com/corekraft/kore/issues/11","repository":{"nameWithOwner":"corekraft/kore"}}]}}]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithAbsentData : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":null}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithTypedGraphQLError : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"errors":[{"type":"GRAPHQL_PARSE_FAILED","message":"Parse error"}]}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithNonBooleanHasNextPage : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{"data":{"repository":{"pullRequests":{"pageInfo":{"hasNextPage":"true","endCursor":null},"nodes":[]}}}}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubWithNoDataField : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = when {
                path == "/graphql" -> 200 to """{}"""
                else -> 404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeaves : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, query)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path.startsWith("/repos/corekraft/kore/issues") -> handleIssuesRest(query)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleIssuesRest(query: String): Pair<Int, String> {
        return try {
            val params = query.split("&").associate { param ->
                val parts = param.split("=", limit = 2)
                if (parts.size == 2) parts[0] to parts[1] else parts[0] to ""
            }
            val labels = params["labels"] ?: ""
            val page = params["page"]?.toIntOrNull() ?: 1
            val state = params["state"] ?: ""

            val isAlpha = labels.startsWith("product-alpha")
            val isBeta = labels.startsWith("product-beta")
            val isMissing = labels.startsWith("product-missing")

            return when {
                isMissing -> 404 to """{"message":"Not Found"}"""
                page == 1 -> {
                    if (isAlpha) {
                        val closedIssue = if (state != "open") """{"number":20,"state":"closed","sub_issues_summary":{"total":0}},""" else ""
                        200 to """[${closedIssue}{"number":21,"state":"open","labels":[{"name":"product-alpha"},{"name":"shape:impl"}],"sub_issues_summary":{"total":0}},{"number":22,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}},{"number":23,"state":"open","sub_issues_summary":{"total":2}}]"""
                    } else if (isBeta) {
                        200 to """[{"number":27,"state":"open","sub_issues_summary":{"total":0}},{"number":28,"state":"open","sub_issues_summary":{"total":1}}]"""
                    } else {
                        200 to """[{"number":21,"state":"open","sub_issues_summary":{"total":0}},{"number":22,"state":"open","sub_issues_summary":{"total":0}},{"number":23,"state":"open","sub_issues_summary":{"total":2}},{"number":24,"state":"open","labels":[{"name":"product-beta"}],"sub_issues_summary":{"total":0}}]"""
                    }
                }
                page == 2 -> {
                    if (isAlpha) {
                        200 to """[{"number":25,"state":"open","sub_issues_summary":{"total":0}},{"number":26,"state":"open","sub_issues_summary":{"total":0}}]"""
                    } else if (isBeta) {
                        200 to """[{"number":27,"state":"open","sub_issues_summary":{"total":0}}]"""
                    } else {
                        200 to """[]"""
                    }
                }
                else -> 200 to """[]"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeavesWithPagination : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, query)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path.startsWith("/repos/corekraft/kore/issues") -> handleIssuesRest(query)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleIssuesRest(query: String): Pair<Int, String> {
        return try {
            val params = query.split("&").associate { param ->
                val parts = param.split("=", limit = 2)
                if (parts.size == 2) parts[0] to parts[1] else parts[0] to ""
            }
            val page = params["page"]?.toIntOrNull() ?: 1

            if (page == 1) {
                val items = (1..95).map { """{"number":${10000+it},"state":"open","sub_issues_summary":{"total":1}}""" }.toMutableList()
                items.addAll(listOf(
                    """{"number":21,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}}""",
                    """{"number":22,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}}""",
                    """{"number":25,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}}""",
                    """{"number":26,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}}""",
                    """{"number":100,"state":"open","pull_request":{"url":"https://github.com/corekraft/kore/pull/100"},"sub_issues_summary":{"total":0}}"""
                ))
                200 to "[" + items.joinToString(",") + "]"
            } else if (page == 2) {
                200 to """[{"number":31,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}},{"number":32,"state":"open","sub_issues_summary":{"total":1}}]"""
            } else {
                200 to """[]"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeavesWithMissingSubIssuesSummary : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, query)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path.startsWith("/repos/corekraft/kore/issues") -> handleIssuesRest(query)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleIssuesRest(query: String): Pair<Int, String> {
        return try {
            val params = query.split("&").associate { param ->
                val parts = param.split("=", limit = 2)
                if (parts.size == 2) parts[0] to parts[1] else parts[0] to ""
            }
            val labels = params["labels"] ?: ""
            val page = params["page"]?.toIntOrNull() ?: 1

            val isAlpha = labels.startsWith("product-alpha")

            return when {
                !isAlpha -> 404 to """{"message":"Not Found"}"""
                page == 1 -> {
                    200 to """[{"number":21,"state":"open"}]"""
                }
                else -> 200 to """[]"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeavesWithMissingTotal : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, query)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path.startsWith("/repos/corekraft/kore/issues") -> handleIssuesRest(query)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleIssuesRest(query: String): Pair<Int, String> {
        return try {
            val params = query.split("&").associate { param ->
                val parts = param.split("=", limit = 2)
                if (parts.size == 2) parts[0] to parts[1] else parts[0] to ""
            }
            val labels = params["labels"] ?: ""
            val page = params["page"]?.toIntOrNull() ?: 1

            val isAlpha = labels.startsWith("product-alpha")

            return when {
                !isAlpha -> 404 to """{"message":"Not Found"}"""
                page == 1 -> {
                    200 to """[{"number":21,"state":"open","sub_issues_summary":{}}]"""
                }
                else -> 200 to """[]"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeavesWithNonIntegralTotal : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    fun testRequests(): List<TestRequest> = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val (status, responseBody) = answer(path, query)
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(path: String, query: String): Pair<Int, String> {
        return when {
            path.startsWith("/repos/corekraft/kore/issues") -> handleIssuesRest(query)
            else -> 404 to """{"message":"Not Found"}"""
        }
    }

    private fun handleIssuesRest(query: String): Pair<Int, String> {
        return try {
            val params = query.split("&").associate { param ->
                val parts = param.split("=", limit = 2)
                if (parts.size == 2) parts[0] to parts[1] else parts[0] to ""
            }
            val labels = params["labels"] ?: ""
            val page = params["page"]?.toIntOrNull() ?: 1

            val isAlpha = labels.startsWith("product-alpha")

            return when {
                !isAlpha -> 404 to """{"message":"Not Found"}"""
                page == 1 -> {
                    200 to """[{"number":21,"state":"open","sub_issues_summary":{"total":"x"}}]"""
                }
                else -> 200 to """[]"""
            }
        } catch (e: Exception) {
            400 to """{"errors":[{"message":"Bad Request"}]}"""
        }
    }

    override fun close() = server.stop(0)
}

class GitHubStubForOpenLeavesPages(private val pages: List<Pair<Int, String>>) : GitHubTestServer {
    private val received = mutableListOf<TestRequest>()
    private val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0)
    override val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    override val requests: List<GitHubStub.Request>
        get() = synchronized(received) { received.map { GitHubStub.Request(it.method, it.path, it.authorization) } }

    init {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            val query = exchange.requestURI.rawQuery ?: ""
            val body = exchange.requestBody.bufferedReader().readText()
            synchronized(received) {
                received += TestRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
            }
            val page = query.split("&").firstOrNull { it.startsWith("page=") }?.substringAfter("=")?.toIntOrNull() ?: 1
            val (status, responseBody) = if (path.startsWith("/repos/corekraft/kore/issues")) {
                pages.getOrNull(page - 1) ?: (200 to "[]")
            } else {
                404 to """{"message":"Not Found"}"""
            }
            val bytes = responseBody.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}
