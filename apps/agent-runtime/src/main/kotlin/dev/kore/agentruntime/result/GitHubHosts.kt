package dev.kore.agentruntime.result

import java.net.URI

class GitHubHosts(
    val api: URI,
    val source: URI,
) {
    companion object {
        val PUBLIC = GitHubHosts(URI.create("https://api.github.com"), URI.create("https://codeload.github.com"))
    }
}
