package dev.kore.agentruntime.result

import java.io.IOException
import java.net.ConnectException
import java.net.InetAddress
import java.net.URI
import java.net.UnknownHostException
import java.net.http.HttpClient
import java.net.http.HttpConnectTimeoutException
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import javax.net.ssl.SSLException

class GitHubUnreachable(message: String) : RuntimeException(message)

class GitHubResponse(
    val status: Int,
    val body: ByteArray,
    val failure: IOException? = null,
)

fun interface GitHubTransport {
    fun send(
        method: String,
        path: String,
        body: ByteArray?,
    ): GitHubResponse
}

class HttpGitHubTransport(
    private val origin: URI,
    private val hosts: GitHubHosts = GitHubHosts.PUBLIC,
    private val bearer: () -> String? = { null },
) : GitHubTransport {
    private val client =
        HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(CONNECT_TIMEOUT).build()

    override fun send(
        method: String,
        path: String,
        body: ByteArray?,
    ): GitHubResponse {
        require(origin == hosts.api || origin == hosts.source) {
            "The service does not call $origin, so it sent nothing. " +
                "Call ${hosts.api} or ${hosts.source}, the GitHub hosts that github-hosts.txt lists."
        }
        require(path.startsWith("/")) { "Start the path of a GitHub call with a slash, so that it stays on $origin." }
        val content =
            body?.let { HttpRequest.BodyPublishers.ofByteArray(it) } ?: HttpRequest.BodyPublishers.noBody()
        val request =
            HttpRequest
                .newBuilder(URI.create("$origin$path"))
                .timeout(TIMEOUT)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .method(method, content)
        bearer()?.let { request.header("Authorization", "Bearer $it") }
        return try {
            val answer = client.send(request.build(), HttpResponse.BodyHandlers.ofByteArray())
            GitHubResponse(answer.statusCode(), answer.body())
        } catch (_: ConnectException) {
            throw unreachable("")
        } catch (_: HttpConnectTimeoutException) {
            throw unreachable("")
        } catch (_: SSLException) {
            throw unreachable(", because the TLS check of its certificate failed")
        } catch (_: IOException) {
            GitHubResponse(NO_ANSWER, ByteArray(0))
        }
    }

    private fun unreachable(cause: String): GitHubUnreachable {
        val port = if (origin.port < 0) TLS_PORT else origin.port
        return GitHubUnreachable(
            "The service cannot connect to ${origin.host} port $port at ${address()}$cause. " +
                "Its network allows only the GitHub IPv4 ranges $RANGES. " +
                "Ask the owner of agent-runtime to check the address against them, then send the call again.",
        )
    }

    private fun address(): String =
        try {
            InetAddress.getAllByName(origin.host).joinToString(" and ") { it.hostAddress }
        } catch (_: UnknownHostException) {
            "no address"
        }

    private companion object {
        const val NO_ANSWER = 0
        const val TLS_PORT = 443
        const val RANGES = "140.82.112.0/20, 192.30.252.0/22, 185.199.108.0/22 and 143.55.64.0/20"
        val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(10)
        val TIMEOUT: Duration = Duration.ofSeconds(60)
    }
}
