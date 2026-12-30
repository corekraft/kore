package dev.kore.lanes.line

import dev.kore.lanes.github.GitHubResult
import tools.jackson.databind.JsonNode

interface LineRest {
    fun get(path: String): GitHubResult<JsonNode>
}
