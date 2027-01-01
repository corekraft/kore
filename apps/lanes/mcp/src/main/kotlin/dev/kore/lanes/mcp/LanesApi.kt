package dev.kore.lanes.mcp

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

data class ApiRoute(
    val method: String,
    val path: String,
    val headers: Map<String, String> = emptyMap(),
    val body: String? = null,
)

data class ApiAnswer(val status: Int, val body: String)

interface LanesApi {
    fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer
}

class HttpLanesApi(private val base: String) : LanesApi {
    private val client: HttpClient by lazy { HttpClient.newHttpClient() }

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer {
        val response = client.send(httpRequestFor(route, headers), HttpResponse.BodyHandlers.ofString())
        return ApiAnswer(response.statusCode(), response.body())
    }

    internal fun httpRequestFor(route: ApiRoute, headers: Map<String, String>): HttpRequest {
        check(base.isNotBlank()) {
            "No lanesApiBase is set. Set the setting `lanesApiBase` to the base address of the Lanes API, such as `https://lanes.example`."
        }
        val builder = HttpRequest.newBuilder(URI.create(base.trimEnd('/') + route.path))
            .method(
                route.method,
                route.body?.let { HttpRequest.BodyPublishers.ofString(it) } ?: HttpRequest.BodyPublishers.noBody(),
            )
        (route.headers + headers).forEach { (name, value) ->
            if (value.any { it.code !in PRINTABLE_ASCII }) {
                throw LanesMcpException(
                    "The header `$name` holds a character outside printable ASCII, such as a line break or a zero-width space. " +
                        "Send a token with printable ASCII characters only.",
                )
            }
            builder.header(name, value)
        }
        return builder.build()
    }
}

internal fun authorizationHeaders(token: String?): Map<String, String> =
    if (token.isNullOrBlank()) emptyMap() else mapOf("Authorization" to "Bearer $token")

private val PRINTABLE_ASCII = 0x20..0x7e
