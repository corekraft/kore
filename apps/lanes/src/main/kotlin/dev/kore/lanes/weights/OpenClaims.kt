package dev.kore.lanes.weights

import dev.kore.lanes.github.GitHubResult

interface OpenClaimCounter {
    fun openClaimsByProduct(): GitHubResult<Map<String, Int>>

    fun openWorkerClaimCount(): GitHubResult<Int>
}
