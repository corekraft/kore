package dev.kore.agentruntime.cluster

import java.io.IOException
import java.net.URI
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import org.slf4j.LoggerFactory
import org.springframework.core.ParameterizedTypeReference
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

class KubernetesTokenUnreadable(val tokenFile: String, reason: String) :
    RuntimeException(
        "The service-account token file $tokenFile cannot be read: $reason. " +
            "Check that the pod mounts the token of its service account at agent-runtime.kubernetes.token-file.",
    )

class RestKubernetesApi(
    baseUrl: String,
    builder: RestClient.Builder,
    private val bearer: () -> String,
) : KubernetesApi {
    constructor(baseUrl: String, tokenFile: String, builder: RestClient.Builder = RestClient.builder()) :
        this(baseUrl, builder, { tokenFrom(tokenFile) })

    private val root = baseUrl.trimEnd('/')
    private val client = builder.build()
    private val json = JsonMapper.builder().build()

    override fun post(path: String, body: Map<String, Any?>): Map<String, Any?> =
        call("POST", path, MediaType.APPLICATION_JSON, body)

    override fun get(path: String): Map<String, Any?> = call("GET", path, null, null)

    override fun patch(path: String, body: Map<String, Any?>): Map<String, Any?> =
        call("PATCH", path, MERGE_PATCH, body)

    override fun delete(path: String): Map<String, Any?> = call("DELETE", path, null, null)

    private fun call(verb: String, path: String, contentType: MediaType?, body: Map<String, Any?>?): Map<String, Any?> {
        val token = bearer()
        log.debug("Kubernetes API {} {}", verb, path)
        val request = client.method(HttpMethod.valueOf(verb)).uri(URI.create("$root$path"))
        request.headers { it.setBearerAuth(token) }
        if (contentType != null) request.contentType(contentType)
        if (body != null) request.body(body)
        return request
            .retrieve()
            .onStatus({ it.isError }) { _, response ->
                val text = String(response.body.readAllBytes(), StandardCharsets.UTF_8)
                throw KubernetesApiError(response.statusCode.value(), path, detailOf(text, token))
            }
            .body(ANSWER)
            ?: emptyMap()
    }

    private fun detailOf(text: String, token: String): String {
        val message =
            try {
                json.readTree(text).path("message").asString("")
            } catch (_: JacksonException) {
                text
            }
        val detail = message.ifBlank { text }.replace(token, REDACTED).trim().take(DETAIL_LIMIT)
        return detail.ifEmpty { "the answer has no body" }
    }

    private companion object {
        val log = LoggerFactory.getLogger(RestKubernetesApi::class.java)
        val MERGE_PATCH = MediaType.parseMediaType("application/merge-patch+json")
        val ANSWER = object : ParameterizedTypeReference<Map<String, Any?>>() {}
        const val REDACTED = "[redacted]"
        const val DETAIL_LIMIT = 300

        private fun tokenFrom(tokenFile: String): String {
            val token =
                try {
                    Files.readString(Path.of(tokenFile)).trim()
                } catch (_: NoSuchFileException) {
                    throw KubernetesTokenUnreadable(tokenFile, "the file does not exist")
                } catch (error: IOException) {
                    throw KubernetesTokenUnreadable(tokenFile, "the read failed with ${error.javaClass.simpleName}")
                }
            if (token.isEmpty()) throw KubernetesTokenUnreadable(tokenFile, "the file is empty")
            return token
        }
    }
}
