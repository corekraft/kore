package dev.kore.lanes.github

import dev.kore.lanes.credentials.chartVariableName
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.net.http.HttpClient
import java.time.Duration
import tools.jackson.databind.JsonNode

class GitHubAdapter(
    baseUrl: String,
    private val repository: String,
    private val credential: String?,
    private val flagSource: FlagSource,
    client: HttpClient = defaultGitHubHttpClient(),
    private val requestTimeout: Duration = Duration.ofSeconds(10),
) : GitHubPort {
    private val rest = GitHubRestClient(baseUrl, repository, credential, client, requestTimeout)

    override fun issue(number: Int): GitHubResult<IssueView> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            val issue = rest.get("issues/$number") ?: return notHeld(number)
            val blockers = rest.required("issues/$number/dependencies/blocked_by?per_page=$PAGE_SIZE")
            if (blockers.size() >= PAGE_SIZE) return tooManyBlockers(number)
            GitHubResult.Done(issueView(number, issue, blockers))
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    override fun parent(number: Int): GitHubResult<Int?> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            rest.get("issues/$number") ?: return notHeld(number)
            val parent = rest.get("issues/$number/parent")
            GitHubResult.Done(parent?.path("number")?.asInt())
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> = notEnabled("setAssignee")

    override fun clearAssignee(number: Int): GitHubResult<Unit> = notEnabled("clearAssignee")

    override fun comment(number: Int, text: String): GitHubResult<Unit> = notEnabled("comment")

    override fun closePullRequest(number: Int): GitHubResult<Unit> = notEnabled("closePullRequest")

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> {
        if (!isOn(CLAIMS_FLAG, flagSource)) {
            return claimsOff()
        }
        return try {
            val pullRequests = mutableListOf<PullRequestView>()
            var cursor: String? = null
            var hasMore = true
            var previousCursor: String? = null
            while (hasMore) {
                val query =
                    """
                    query(${'$'}owner: String!, ${'$'}name: String!, ${'$'}after: String) {
                      repository(owner: ${'$'}owner, name: ${'$'}name) {
                        pullRequests(states: OPEN, first: 50, after: ${'$'}after) {
                          pageInfo {
                            hasNextPage
                            endCursor
                          }
                          nodes {
                            number
                            title
                            url
                            closingIssuesReferences(first: 20) {
                              pageInfo {
                                hasNextPage
                                endCursor
                              }
                              nodes {
                                number
                                title
                                url
                                repository {
                                  nameWithOwner
                                }
                                labels(first: 50) {
                                  pageInfo {
                                    hasNextPage
                                    endCursor
                                  }
                                  nodes {
                                    name
                                  }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                    """.trimIndent()
                val variables = mapOf(
                    "owner" to repository.substringBefore("/"),
                    "name" to repository.substringAfter("/"),
                    "after" to cursor
                )
                val response = rest.graphql(query, variables)
                val dataNode = response.path("data")
                if (dataNode.isNull || dataNode.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent data. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                val repositoryNode = dataNode.path("repository")
                if (repositoryNode.isNull || repositoryNode.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent data. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                val prsNode = repositoryNode.path("pullRequests")
                val pageInfo = prsNode.path("pageInfo")
                if (pageInfo.isNull || pageInfo.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent pageInfo. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                val prNodesArray = prsNode.path("nodes")
                if (!prNodesArray.isArray) return unavailable(GitHubRequestFailed("/graphql", null, reason = "nodes not array. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                if (!pageInfo.path("hasNextPage").isBoolean) return unavailable(GitHubRequestFailed("/graphql", null, reason = "hasNextPage not boolean. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                hasMore = pageInfo.path("hasNextPage").asBoolean(false)
                val newCursor = pageInfo.path("endCursor").asText(null)
                if (hasMore && newCursor == null) return unavailable(GitHubRequestFailed("/graphql", null, reason = "bad cursor. GitHub reports a next page but gives no new cursor. Read again later.", method = "POST"))
                if (hasMore && newCursor == previousCursor) return unavailable(GitHubRequestFailed("/graphql", null, reason = "bad cursor. GitHub reports a next page but gives no new cursor. Read again later.", method = "POST"))
                previousCursor = cursor
                cursor = newCursor
                for (prNode in prNodesArray) {
                    val prNumber = prNode.path("number").asInt()
                    val issuesRef = prNode.path("closingIssuesReferences")
                    val issuesPageInfo = issuesRef.path("pageInfo")
                    if (issuesPageInfo.isNull || issuesPageInfo.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent pageInfo. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                    if (!issuesPageInfo.path("hasNextPage").isBoolean) return unavailable(GitHubRequestFailed("/graphql", null, reason = "hasNextPage not boolean. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                    val issuesArray = issuesRef.path("nodes")
                    if (!issuesArray.isArray) return unavailable(GitHubRequestFailed("/graphql", null, reason = "nodes not array. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                    val prTitle = prNode.path("title").asText()
                    val prUrl = prNode.path("url").asText()
                    val issues = mutableListOf<LinkedIssue>()
                    var unreadable = issuesPageInfo.path("hasNextPage").asBoolean(false)
                    if (!unreadable) {
                        for (issueNode in issuesArray) {
                            val issueRepository = issueNode.path("repository").path("nameWithOwner").asText(null)
                            if (issueRepository == null) {
                                unreadable = true
                                break
                            }
                            if (!issueRepository.equals(repository, ignoreCase = true)) {
                                unreadable = true
                                break
                            }
                            val issueNumber = issueNode.path("number").asInt()
                            val labelsRef = issueNode.path("labels")
                            if (labelsRef.isNull || labelsRef.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent labels. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                            val labelsPageInfo = labelsRef.path("pageInfo")
                            if (labelsPageInfo.isNull || labelsPageInfo.isMissingNode) return unavailable(GitHubRequestFailed("/graphql", null, reason = "absent pageInfo. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                            if (!labelsPageInfo.path("hasNextPage").isBoolean) return unavailable(GitHubRequestFailed("/graphql", null, reason = "hasNextPage not boolean. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                            if (labelsPageInfo.path("hasNextPage").asBoolean(false)) {
                                unreadable = true
                                break
                            }
                            val labelsArray = labelsRef.path("nodes")
                            if (!labelsArray.isArray) return unavailable(GitHubRequestFailed("/graphql", null, reason = "nodes not array. The answer does not match the query. Compare the query with the GitHub schema, then read again.", method = "POST"))
                            val issueTitle = issueNode.path("title").asText()
                            val issueUrl = issueNode.path("url").asText()
                            val labels = mutableListOf<String>()
                            for (labelNode in labelsArray) {
                                labels += labelNode.path("name").asText()
                            }
                            issues += LinkedIssue(issueNumber, issueTitle, issueUrl, labels)
                        }
                    }
                    if (unreadable) issues.clear()
                    pullRequests += PullRequestView(prNumber, prTitle, prUrl, issues, unreadable)
                }
            }
            GitHubResult.Done(pullRequests)
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
        if (!SLUG.matches(productSlug)) return badProductSlug()
        return try {
            val leaves = mutableMapOf<Int, OpenLeaf>()
            var page = 1
            var hasMore = true
            while (hasMore) {
                if (page > PAGE_LIMIT) return pageLimitReached(productSlug)
                val path = "issues?labels=product-$productSlug&state=open&per_page=100&page=$page"
                val notFound =
                    if (credential == null) {
                        "GitHub answered 404 to GET $path. The repository $repository may be private, and no credential is set. Set the variable ${chartVariableName(GitHubPortSelector.REFERENCE)} for the credential ${GitHubPortSelector.REFERENCE}, then restart the service and read again."
                    } else {
                        "GitHub answered 404 to GET $path. Check the repository name and the read right of the credential, then read again."
                    }
                val response = rest.get(path) ?: return unavailable(GitHubRequestFailed(path, 404, reason = notFound, method = "GET"))
                if (!response.isArray) return unavailable(GitHubRequestFailed(path, null, reason = "response not array. The answer does not match the request. Read again later.", method = "GET"))
                if (response.isEmpty) {
                    hasMore = false
                } else {
                    for (issueNode in response) {
                        val pullRequestField = issueNode.path("pull_request")
                        if (!pullRequestField.isNull && !pullRequestField.isMissingNode) {
                            continue
                        }
                        val subIssuesSummary = issueNode.path("sub_issues_summary")
                        if (subIssuesSummary.isNull || subIssuesSummary.isMissingNode) {
                            return unavailable(GitHubRequestFailed(path, null, reason = "absent sub_issues_summary. Lanes cannot tell which issues are leaves. Check the base address and the GitHub API version, then read again.", method = "GET"))
                        }
                        val totalField = subIssuesSummary.path("total")
                        if (totalField.isNull || totalField.isMissingNode) {
                            return unavailable(GitHubRequestFailed(path, null, reason = "absent total. Lanes cannot tell which issues are leaves. Check the base address and the GitHub API version, then read again.", method = "GET"))
                        }
                        if (!totalField.isIntegralNumber || !totalField.canConvertToInt()) {
                            return unavailable(GitHubRequestFailed(path, null, reason = "total not integral. Lanes cannot tell which issues are leaves. Check the base address and the GitHub API version, then read again.", method = "GET"))
                        }
                        val totalCount = totalField.asInt()
                        if (totalCount == 0) {
                            val labelsField = issueNode.path("labels")
                            if (labelsField.isNull || labelsField.isMissingNode) {
                                return unavailable(GitHubRequestFailed(path, null, reason = "absent labels. Lanes cannot tell which labels an open leaf holds. Check the base address and the GitHub API version, then read again.", method = "GET"))
                            }
                            val number = issueNode.path("number").asInt()
                            leaves.putIfAbsent(number, OpenLeaf(number, fieldsOf(issueNode, "labels", "name")))
                        }
                    }
                    if (response.size() < 100) {
                        hasMore = false
                    } else {
                        page += 1
                    }
                }
            }
            GitHubResult.Done(leaves.values.sortedBy { it.number })
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    private fun badProductSlug(): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "bad-request",
            message = "The product is not a slug. Send a lower-case slug such as `lanes`.",
        )

    private fun pageLimitReached(productSlug: String): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "page-limit",
            message = "Lanes cannot list 5000 or more open leaves of the product `$productSlug`. Close or relabel the finished leaves of the product, then read again.",
        )

    private fun tooManyBlockers(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "too-many-blockers",
            message = "Issue $number has $PAGE_SIZE blockers, the most one page holds, so the list may be cut short. Count the open blockers on GitHub before you trust the list.",
        )

    private fun issueView(number: Int, issue: JsonNode, blockers: JsonNode): IssueView =
        IssueView(
            number = number,
            state = if (issue.path("state").asText() == "closed") IssueState.CLOSED else IssueState.OPEN,
            labels = fieldsOf(issue, "labels", "name"),
            assignees = fieldsOf(issue, "assignees", "login"),
            subIssueCount = issue.path("sub_issues_summary").path("total").asInt(0),
            openBlockers =
                blockers.filter { it.path("state").asText() == "open" }.map { it.path("number").asInt() },
            title = textOrEmpty(issue.path("title")),
            text = textOrEmpty(issue.path("body")),
            authorLogin = textOrNull(issue.path("user").path("login")),
            authorType = textOrNull(issue.path("user").path("type")),
        )

    private fun textOrEmpty(node: JsonNode): String = textOrNull(node) ?: ""

    private fun textOrNull(node: JsonNode): String? = if (node.isTextual) node.asText() else null

    private fun fieldsOf(issue: JsonNode, arrayName: String, field: String): List<String> {
        val values = mutableListOf<String>()
        for (item in issue.path(arrayName)) {
            values += item.path(field).asText()
        }
        return values
    }

    private fun notHeld(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "issue-not-found",
            message = "Issue $number is not on $repository. Check the number, and check that the credential can read $repository.",
            leaf = number,
        )

    private fun claimsOff(): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "not-enabled",
            message = "The GitHub adapter reads nothing while the flag $CLAIMS_FLAG is off. Turn $CLAIMS_FLAG on, then read again.",
        )

    private fun unavailable(failure: GitHubRequestFailed): GitHubResult.Refused =
        GitHubResult.Refused(code = "github-unavailable", message = failure.message.orEmpty())

    private fun notEnabled(write: String): Nothing = throw NotEnabledException(write)

    companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val PAGE_SIZE = 100
        const val PAGE_LIMIT = 50
        val SLUG = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")
    }
}

class NotEnabledException(write: String) :
    RuntimeException(
        "The GitHub adapter does not write yet, so $write throws not-enabled. Read with issue or parent, and use the fake GitHub port in tests."
    ) {
    val code: String = "not-enabled"
}
