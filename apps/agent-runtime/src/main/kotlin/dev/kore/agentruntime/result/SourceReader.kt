package dev.kore.agentruntime.result

import tools.jackson.databind.json.JsonMapper
import java.net.URLEncoder
import java.util.Base64

class MainSource(
    val commit: String,
    val tarGz: ByteArray,
)

class SourceNotRead(message: String) : RuntimeException(message)

class SourceReader(
    private val github: GitHubTransport,
    private val archive: GitHubTransport,
) {
    fun read(): MainSource? {
        val head = get("commits/main")
        if (head.status != OK) return null
        val commit = mapper.readTree(head.body).path("sha").asString()
        val tarball = archive.send("GET", "/corekraft/kore/legacy.tar.gz/$commit", null)
        return if (tarball.status == OK) MainSource(commit, tarball.body) else null
    }

    fun file(
        commit: String,
        path: String,
    ): ByteArray? {
        val encoded = path.split('/').joinToString("/") { URLEncoder.encode(it, Charsets.UTF_8).replace("+", "%20") }
        val response = get("contents/$encoded?ref=$commit")
        if (response.status == NOT_FOUND) return null
        if (response.status != OK) {
            throw SourceNotRead(
                "GitHub answered ${response.status} for a file of the source, so the result is not checked. " +
                    "Wait some minutes, then ask for the state again.",
            )
        }
        return Base64.getMimeDecoder().decode(mapper.readTree(response.body).path("content").asString())
    }

    private fun get(part: String) = github.send("GET", "/repos/corekraft/kore/$part", null)

    private companion object {
        const val OK = 200
        const val NOT_FOUND = 404
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
