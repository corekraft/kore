package dev.kore.agentruntime.result

import java.io.IOException
import java.io.InputStream
import java.net.ConnectException
import java.net.InetAddress
import java.net.URI
import java.net.UnknownHostException
import java.net.http.HttpClient
import java.net.http.HttpConnectTimeoutException
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.net.ssl.SSLHandshakeException

const val GITHUB_ANSWER_BYTES = 40 * 1024 * 1024

class GitHubUnreachable(
    message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause)

class GitHubResponse(
    val status: Int,
    val body: ByteArray,
    val failure: IOException? = null,
    val retry: Boolean = true,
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
    private val bodyLimit: Duration = BODY_LIMIT,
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
            val answer = client.send(request.build(), HttpResponse.BodyHandlers.ofInputStream())
            val body = bodyWithin(answer)
            if (body.size > GITHUB_ANSWER_BYTES) {
                val over = "The answer of GitHub is over $GITHUB_ANSWER_BYTES bytes, so the service stopped reading it."
                GitHubResponse(NO_ANSWER, ByteArray(0), IOException(over), retry = false)
            } else {
                GitHubResponse(answer.statusCode(), body)
            }
        } catch (failure: ConnectException) {
            throw unreachable(failure)
        } catch (failure: HttpConnectTimeoutException) {
            throw unreachable(failure)
        } catch (failure: SSLHandshakeException) {
            throw handshakeFailed(failure)
        } catch (failure: IOException) {
            GitHubResponse(NO_ANSWER, ByteArray(0), IOException(afterConnect(failure), failure))
        }
    }

    private fun afterConnect(failure: IOException): String {
        val cause = failure.message ?: failure.javaClass.simpleName
        return "The connection to ${target()} ended before GitHub answered, with the cause $cause. " +
            "The call may or may not have been done. Ask the owner of agent-runtime to check the network " +
            "between the pod and GitHub, before you send the call again."
    }

    private fun bodyWithin(answer: HttpResponse<InputStream>): ByteArray {
        val reader = CompletableFuture.supplyAsync { answer.body().use { it.readNBytes(GITHUB_ANSWER_BYTES + 1) } }
        return try {
            reader.get(bodyLimit.toMillis(), TimeUnit.MILLISECONDS)
        } catch (_: TimeoutException) {
            reader.cancel(true)
            answer.body().close()
            throw IOException(
                "The answer of ${target()} did not end within ${bodyLimit.toSeconds()} seconds, so the service " +
                    "stopped reading it. Send the call again. If it stalls again, ask the owner of agent-runtime " +
                    "to check the network between the pod and GitHub.",
            )
        } catch (failure: ExecutionException) {
            throw failure.cause as? IOException ?: IOException(failure.cause)
        }
    }

    private fun unreachable(failure: IOException): GitHubUnreachable {
        if (address() == null) {
            return GitHubUnreachable(
                "The service finds no address for ${origin.host}, so it sent nothing. Ask the owner of " +
                    "agent-runtime to check the DNS of the pod and the DNS rule of its network policy. " +
                    "Then send the call again.",
                failure,
            )
        }
        return GitHubUnreachable(
            "The service cannot connect to ${target()}. A possible cause is the network policy, which must allow " +
                "this port for that address and no other. Report that address to the owner of agent-runtime, " +
                "then send the call again.",
            failure,
        )
    }

    private fun handshakeFailed(failure: IOException) =
        GitHubUnreachable(
            "The TLS handshake with ${target()} failed, so the service sent nothing. Ask the owner of " +
                "agent-runtime to read the cause of this error, then to check the certificate at that address " +
                "and the trust store of the image. Then send the call again.",
            failure,
        )

    private fun target(): String {
        val port = if (origin.port < 0) TLS_PORT else origin.port
        return "${origin.host} port $port at ${address() ?: "an unknown address"}"
    }

    private fun address(): String? =
        try {
            InetAddress.getAllByName(origin.host).joinToString(" and ") { it.hostAddress }
        } catch (_: UnknownHostException) {
            null
        }

    private companion object {
        const val NO_ANSWER = 0
        const val TLS_PORT = 443
        val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(10)
        val TIMEOUT: Duration = Duration.ofSeconds(60)
        val BODY_LIMIT: Duration = Duration.ofSeconds(120)
    }
}
