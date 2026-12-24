package dev.kore.agentruntime.result

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.Base64

class GitHubResponse(
    val status: Int,
    val body: ByteArray,
)

fun interface GitHubTransport {
    fun send(
        method: String,
        path: String,
        body: ByteArray?,
    ): GitHubResponse
}

class HoldingWriteFailed(message: String) : RuntimeException(message)

class GitHubHoldingRepository(
    private val github: GitHubTransport,
    repository: String,
) : HoldingRepository {
    private val git = "/repos/$repository/git"

    init {
        require(!repository.equals(KORE, ignoreCase = true)) {
            "blocked: $repository cannot be the holding repository, because the service writes nothing to it; " +
                "name the private holding repository"
        }
    }

    override fun head(branch: String): String? {
        val path = "$git/ref/heads/$branch"
        val response = github.send("GET", path, null)
        if (response.status == NOT_FOUND) return null
        return read(response, OK, "GET", path).path("object").path("sha").asString()
    }

    override fun treeOf(commit: String): String {
        val path = "$git/commits/$commit"
        return read(github.send("GET", path, null), OK, "GET", path).path("tree").path("sha").asString()
    }

    override fun blob(content: ByteArray): String =
        create("blobs", mapOf("content" to Base64.getEncoder().encodeToString(content), "encoding" to "base64"))

    override fun tree(entries: List<TreeEntry>): String =
        create(
            "trees",
            mapOf(
                "tree" to
                    entries.map {
                        mapOf("path" to it.path, "mode" to it.mode, "type" to "blob", "sha" to it.blob)
                    },
            ),
        )

    override fun commit(
        message: String,
        tree: String,
        parent: String?,
    ): String = create("commits", mapOf("message" to message, "tree" to tree, "parents" to listOfNotNull(parent)))

    override fun createBranch(
        branch: String,
        commit: String,
    ) {
        create("refs", mapOf("ref" to "refs/heads/$branch", "sha" to commit))
    }

    override fun advanceBranch(
        branch: String,
        commit: String,
    ) {
        send("PATCH", "$git/refs/heads/$branch", mapOf("sha" to commit, "force" to false), OK)
    }

    private fun create(
        kind: String,
        body: Map<String, Any>,
    ): String = send("POST", "$git/$kind", body, CREATED).path("sha").asString()

    private fun send(
        method: String,
        path: String,
        body: Map<String, Any>,
        expected: Int,
    ): JsonNode = read(github.send(method, path, mapper.writeValueAsBytes(body)), expected, method, path)

    private fun read(
        response: GitHubResponse,
        expected: Int,
        method: String,
        path: String,
    ): JsonNode {
        if (response.status != expected) {
            throw HoldingWriteFailed(
                "GitHub answered ${response.status} to $method $path, so nothing more goes to the holding repository. " +
                    "Check that the App can write contents there and that the repository has a first commit, " +
                    "then send the result again.",
            )
        }
        return mapper.readTree(response.body)
    }

    private companion object {
        const val KORE = "corekraft/kore"
        const val OK = 200
        const val CREATED = 201
        const val NOT_FOUND = 404
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
