package dev.kore.lanes.line

import dev.kore.lanes.github.GitHubResult
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class FakeLineRest(
    private val answer: (String) -> GitHubResult<JsonNode> = { done("[]") },
) : LineRest {
    val paths: MutableList<String> = mutableListOf()

    override fun get(path: String): GitHubResult<JsonNode> {
        paths += path
        return answer(path)
    }

    companion object {
        private val MAPPER: JsonMapper = JsonMapper.builder().build()

        fun done(json: String): GitHubResult<JsonNode> = GitHubResult.Done(MAPPER.readTree(json))

        fun refused(code: String = "github-unavailable", message: String = "GitHub answered status 500.") =
            GitHubResult.Refused(code, message)

        fun page(json: String): GitHubResult<JsonNode> = done(json)
    }
}
