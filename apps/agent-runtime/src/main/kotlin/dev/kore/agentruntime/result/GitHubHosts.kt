package dev.kore.agentruntime.result

import java.net.URI

private const val LIST = "/github-hosts.txt"

class GitHubHosts(
    val api: URI,
    val source: URI,
) {
    companion object {
        val PUBLIC = listed()

        private fun listed(): GitHubHosts {
            val list =
                checkNotNull(GitHubHosts::class.java.getResource(LIST)) {
                    "The service holds no file $LIST. Build it with the GitHub hosts in that file."
                }
            return of(list.readText().lines().filter(String::isNotBlank))
        }

        internal fun of(names: List<String>): GitHubHosts {
            fun origin(first: String) =
                URI.create(
                    "https://" +
                        checkNotNull(names.singleOrNull { it.startsWith(first) }) {
                            "The file $LIST needs one host that starts with $first. Add that host, and no other one."
                        },
                )

            val hosts = GitHubHosts(origin("api."), origin("codeload."))
            check(names.size == 2) { "The file $LIST holds the API host and the source host. Remove each other line." }
            return hosts
        }
    }
}
