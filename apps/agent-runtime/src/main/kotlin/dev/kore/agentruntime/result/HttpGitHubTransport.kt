package dev.kore.agentruntime.result

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

class HttpGitHubTransport(
    private val url: String,
    private val bearer: () -> String? = { null },
) : GitHubTransport {
    private val client =
        HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).connectTimeout(TIMEOUT).build()

    override fun send(
        method: String,
        path: String,
        body: ByteArray?,
    ): GitHubResponse {
        val content =
            body?.let { HttpRequest.BodyPublishers.ofByteArray(it) } ?: HttpRequest.BodyPublishers.noBody()
        val request =
            HttpRequest
                .newBuilder(URI.create("$url$path"))
                .timeout(TIMEOUT)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .method(method, content)
        bearer()?.let { request.header("Authorization", "Bearer $it") }
        return try {
            val answer = client.send(request.build(), HttpResponse.BodyHandlers.ofByteArray())
            GitHubResponse(answer.statusCode(), answer.body())
        } catch (_: IOException) {
            GitHubResponse(NO_ANSWER, ByteArray(0))
        }
    }

    private companion object {
        const val NO_ANSWER = 0
        val TIMEOUT: Duration = Duration.ofSeconds(60)
    }
}
