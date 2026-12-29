package dev.kore.lanes.weights

import dev.kore.lanes.github.GitHubResult

interface OpenClaimCounter {
    fun openClaimsByProduct(): GitHubResult<Map<String, Int>>
}

class ZeroOpenClaimCounter : OpenClaimCounter {
    override fun openClaimsByProduct(): GitHubResult<Map<String, Int>> = GitHubResult.Done(emptyMap())
}
