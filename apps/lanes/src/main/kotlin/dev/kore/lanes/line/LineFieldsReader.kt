package dev.kore.lanes.line

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.push.SourceFields
import dev.kore.lanes.push.SourceItem
import java.time.Duration
import java.time.Instant
import tools.jackson.databind.JsonNode

data class LineSubIssue(
    val number: Int,
    val title: String,
    val link: String,
    val state: IssueState,
    val blockedBy: Int = 0,
    val totalBlockedBy: Int = 0,
)

private data class OpenPullRequest(
    val number: Int,
    val title: String,
    val link: String,
    val linkedIssues: Set<Int>,
)

private data class OpenAsk(
    val number: Int,
    val title: String,
    val link: String,
    val labels: Set<String>,
)

private class ProductFields {
    val openSubIssues: LinkedHashMap<Int, LineSubIssue> = linkedMapOf()
    val currentWork: LinkedHashMap<Int, LineSubIssue> = linkedMapOf()
    val pullRequests: MutableList<SourceItem> = mutableListOf()
    val asks: MutableList<SourceItem> = mutableListOf()
}

private data class LineFieldsSnapshot(
    val readAt: Instant,
    val fieldsByProduct: Map<String, SourceFields>,
) {
    fun fieldsFor(product: String): SourceFields = fieldsByProduct[product] ?: SourceFields()
}

private class ReadCalls {
    var count = 0
}

private class ReadOutcome(
    val result: GitHubResult<LineFieldsSnapshot>,
    val calls: Int,
)

class LineFieldsReader(
    private val rest: LineRest,
    private val flags: FlagSource,
    private val now: () -> Instant,
    private val repository: String,
    private val fieldsEnabled: Boolean = false,
    private val log: (String) -> Unit = {},
) {
    private val lock = Any()
    private var attemptedAt: Instant? = null
    private var lastSnapshot: LineFieldsSnapshot? = null
    private var reading = false
    private val blockedBy = BlockedByReader(rest, log)

    fun fieldsFor(product: String, allRequests: List<SourceRequest>): SourceFields {
        if (!fieldsEnabled) return SourceFields()
        if (!isOn("lanes-view", flags)) return SourceFields()
        val readAt = now()
        var snapshot: LineFieldsSnapshot? = null
        val due =
            synchronized(lock) {
                val lastAttempt = attemptedAt
                val startRead = !reading && (lastAttempt == null || Duration.between(lastAttempt, readAt) >= READ_EVERY)
                if (startRead) {
                    attemptedAt = readAt
                    reading = true
                } else {
                    snapshot = lastSnapshot
                }
                startRead
            }
        if (!due) return snapshotFields(snapshot, product, readAt)
        val outcome =
            try {
                readAll(allRequests, readAt)
            } catch (failure: Throwable) {
                synchronized(lock) { reading = false }
                throw failure
            }
        snapshot =
            synchronized(lock) {
                reading = false
                when (val result = outcome.result) {
                    is GitHubResult.Done -> {
                        lastSnapshot = result.value
                        result.value
                    }
                    is GitHubResult.Refused -> lastSnapshot
                }
            }
        when (val result = outcome.result) {
            is GitHubResult.Done -> log("line-fields-read calls=${outcome.calls}")
            is GitHubResult.Refused -> log("line-fields-refused ${result.code}: ${result.message} calls=${outcome.calls}")
        }
        return snapshotFields(snapshot, product, readAt)
    }

    private fun snapshotFields(snapshot: LineFieldsSnapshot?, product: String, readAt: Instant): SourceFields {
        if (snapshot == null) return SourceFields()
        if (Duration.between(snapshot.readAt, readAt) > READ_EVERY) return SourceFields()
        return snapshot.fieldsFor(product)
    }

    private fun readAll(allRequests: List<SourceRequest>, readAt: Instant): ReadOutcome {
        val calls = ReadCalls()
        val result =
            try {
                val products = allRequests.map { it.product }.distinct()
                val requestIssues = allRequests.mapNotNull { issueNumberIn(it.link) }.distinct()
                val subIssuesByRequest = linkedMapOf<Int, List<LineSubIssue>>()
                for (number in requestIssues) {
                    when (val subIssues = readSubIssues(number, calls)) {
                        is GitHubResult.Refused -> return ReadOutcome(subIssues, calls.count)
                        is GitHubResult.Done -> subIssuesByRequest[number] = subIssues.value
                    }
                }
                val pullRequests =
                    when (val read = readOpenPullRequests(calls)) {
                        is GitHubResult.Refused -> return ReadOutcome(read, calls.count)
                        is GitHubResult.Done -> read.value
                    }
                val asks =
                    when (val read = readOpenAsks(calls)) {
                        is GitHubResult.Refused -> return ReadOutcome(read, calls.count)
                        is GitHubResult.Done -> read.value
                    }
                GitHubResult.Done(snapshotOf(allRequests, products, subIssuesByRequest, pullRequests, asks, readAt))
            } catch (failure: IncompleteAnswer) {
                GitHubResult.Refused("line-answer-incomplete", failure.message.orEmpty())
            }
        return ReadOutcome(result, calls.count)
    }

    private fun readSubIssues(requestNumber: Int, calls: ReadCalls): GitHubResult<List<LineSubIssue>> =
        when (
            val pages =
                readPages(calls) { page ->
                    "issues/$requestNumber/sub_issues?per_page=$PAGE_SIZE&page=$page"
                }
        ) {
            is GitHubResult.Refused -> pages
            is GitHubResult.Done ->
                GitHubResult.Done(
                    pages.value.map { item ->
                        val path = "issues/$requestNumber/sub_issues"
                        LineSubIssue(
                            number = intField(item, "number", path),
                            title = textField(item, "title", path),
                            link = textField(item, "html_url", path),
                            state = if (textField(item, "state", path) == "open") IssueState.OPEN else IssueState.CLOSED,
                            blockedBy = nestedIntField(item, "issue_dependencies_summary", "blocked_by", path),
                            totalBlockedBy = nestedIntField(item, "issue_dependencies_summary", "total_blocked_by", path),
                        )
                    },
                )
        }

    private fun readOpenPullRequests(calls: ReadCalls): GitHubResult<List<OpenPullRequest>> =
        when (val pages = readPages(calls) { page -> "pulls?state=open&per_page=$PAGE_SIZE&page=$page" }) {
            is GitHubResult.Refused -> pages
            is GitHubResult.Done ->
                GitHubResult.Done(
                    dedupeByNumber(
                        pages.value.map { item ->
                            val path = "pulls"
                            if (!item.has("body")) throw IncompleteAnswer("body", path)
                            val body = item.get("body").takeIf { it.isString }?.asString().orEmpty()
                            OpenPullRequest(
                                number = intField(item, "number", path),
                                title = textField(item, "title", path),
                                link = textField(item, "html_url", path),
                                linkedIssues = linkedIssueNumbers(body),
                            )
                        },
                    ) { it.number },
                )
        }

    private fun readOpenAsks(calls: ReadCalls): GitHubResult<List<OpenAsk>> {
        val asks = linkedMapOf<Int, OpenAsk>()
        for (label in ASK_LABELS) {
            when (
                val pages =
                    readPages(calls) { page ->
                        "issues?state=open&labels=$label&per_page=$PAGE_SIZE&page=$page"
                    }
            ) {
                is GitHubResult.Refused -> return pages
                is GitHubResult.Done ->
                    for (item in pages.value) {
                        if (item.path("pull_request").isObject) continue
                        val path = "issues?state=open&labels=$label"
                        val ask =
                            OpenAsk(
                                number = intField(item, "number", path),
                                title = textField(item, "title", path),
                                link = textField(item, "html_url", path),
                                labels = labelsOf(item, path),
                            )
                        asks.putIfAbsent(ask.number, ask)
                    }
            }
        }
        return GitHubResult.Done(asks.values.toList())
    }

    private fun readPages(calls: ReadCalls, pathOf: (Int) -> String): GitHubResult<List<JsonNode>> {
        val items = mutableListOf<JsonNode>()
        var page = 1
        while (true) {
            val path = pathOf(page)
            if (page > PAGE_LIMIT) {
                return GitHubResult.Refused(
                    "page-limit",
                    "The read needs more than $PAGE_LIMIT pages of GET $path, so it returns no list. " +
                        "Close older items or narrow the read, then read again.",
                )
            }
            calls.count++
            when (val answer = rest.get(path)) {
                is GitHubResult.Refused -> return answer
                is GitHubResult.Done -> {
                    val body = answer.value
                    if (!body.isArray) {
                        return GitHubResult.Refused(
                            "line-answer-incomplete",
                            "GitHub answered GET $path with no JSON list. Check the base address and the GitHub API version, then read again.",
                        )
                    }
                    for (item in body) items.add(item)
                    if (body.size() < PAGE_SIZE) return GitHubResult.Done(items)
                    page++
                }
            }
        }
    }

    private fun snapshotOf(
        allRequests: List<SourceRequest>,
        products: List<String>,
        subIssuesByRequest: Map<Int, List<LineSubIssue>>,
        pullRequests: List<OpenPullRequest>,
        asks: List<OpenAsk>,
        readAt: Instant,
    ): LineFieldsSnapshot {
        val fieldsByProduct = products.associateWith { ProductFields() }.toMutableMap()
        for (request in allRequests) {
            val number = issueNumberIn(request.link) ?: continue
            val fields = fieldsByProduct.getValue(request.product)
            for (subIssue in subIssuesByRequest[number].orEmpty()) {
                if (subIssue.state == IssueState.OPEN) fields.openSubIssues.putIfAbsent(subIssue.number, subIssue)
            }
        }
        for (pullRequest in pullRequests) {
            for ((product, fields) in fieldsByProduct) {
                val linked =
                    pullRequest.linkedIssues
                        .mapNotNull { fields.openSubIssues[it] }
                        .distinctBy { it.number }
                if (linked.isNotEmpty()) {
                    fields.pullRequests += SourceItem(pullRequest.title, pullRequest.link)
                    for (subIssue in linked) fields.currentWork.putIfAbsent(subIssue.number, subIssue)
                }
            }
        }
        for (ask in asks) {
            for ((product, fields) in fieldsByProduct) {
                if ("$PRODUCT_LABEL_PREFIX$product" in ask.labels) {
                    fields.asks += SourceItem(ask.title, ask.link)
                }
            }
        }
        val blockersByProduct =
            blockedBy.read(
                at = readAt,
                subIssuesByProduct = fieldsByProduct.mapValues { (_, fields) -> fields.openSubIssues.values.toList() },
            )
        return LineFieldsSnapshot(
            readAt = readAt,
            fieldsByProduct =
                fieldsByProduct.mapValues { (product, fields) ->
                    SourceFields(
                        currentWork = fields.currentWork.values.map { SourceItem(it.title, it.link) },
                        blockers = blockersByProduct[product],
                        asks = fields.asks,
                        pullRequests = fields.pullRequests,
                        fieldsReadAt = readAt,
                    )
                },
        )
    }

    private fun issueNumberIn(link: String): Int? =
        if ("/issues/" in link) link.substringAfterLast("/").toIntOrNull() else null

    private fun intField(item: JsonNode, field: String, path: String): Int {
        val value = item.get(field)
        if (value == null || !value.isIntegralNumber || !value.canConvertToInt()) throw IncompleteAnswer(field, path)
        return value.asInt()
    }

    private fun nestedIntField(item: JsonNode, objectField: String, field: String, path: String): Int {
        val parent = item.get(objectField)
        if (parent == null || !parent.isObject) throw IncompleteAnswer("$objectField.$field", path)
        val value = parent.get(field)
        if (value == null || !value.isIntegralNumber || !value.canConvertToInt()) {
            throw IncompleteAnswer("$objectField.$field", path)
        }
        return value.asInt()
    }

    private fun textField(item: JsonNode, field: String, path: String): String {
        val value = item.get(field)
        if (value == null || !value.isString) throw IncompleteAnswer(field, path)
        return value.asString()
    }

    private fun labelsOf(item: JsonNode, path: String): Set<String> {
        val labels = item.get("labels")
        if (labels == null || !labels.isArray) throw IncompleteAnswer("labels", path)
        val names = linkedSetOf<String>()
        for (label in labels) {
            val name = label.get("name")
            if (name == null || !name.isString) throw IncompleteAnswer("name", path)
            names += name.asString()
        }
        return names
    }

    private fun <T> dedupeByNumber(items: List<T>, number: (T) -> Int): List<T> {
        val unique = linkedMapOf<Int, T>()
        for (item in items) unique.putIfAbsent(number(item), item)
        return unique.values.toList()
    }

    private fun linkedIssueNumbers(body: String): Set<Int> =
        LINKED_ISSUES.findAll(body)
            .flatMap { phrase -> LINKED_REF.findAll(phrase.value) }
            .mapNotNull { match ->
                val namedRepository = match.groupValues[1].ifEmpty { match.groupValues[3] }
                if (namedRepository.isNotEmpty() && !namedRepository.equals(repository, ignoreCase = true)) return@mapNotNull null
                match.groupValues[2].ifEmpty { match.groupValues[4] }.toIntOrNull()
            }
            .toSet()

    private class IncompleteAnswer(val field: String, val path: String) :
        RuntimeException(
            "GitHub answered GET $path with no `$field`, so the line read returns no list. " +
                "Read again later. If GitHub keeps sending it without `$field`, check that endpoint on GitHub.",
        )

    private companion object {
        const val PAGE_SIZE = 100
        const val PAGE_LIMIT = 50
        const val PRODUCT_LABEL_PREFIX = "product-"
        val ASK_LABELS = listOf("ready-for-human", "decision:one-way-wait")
        val READ_EVERY: Duration = Duration.ofMinutes(60)
        val LINKED_ISSUES =
            Regex(
                """(?i)\b(?:refs|closes|fixes|resolves)\b\s*:?\s*(?:https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/issues/\d+|(?:[A-Za-z0-9._-]+/[A-Za-z0-9._-]+)?#\d+)(?:\s*(?:,|\band\b)\s*(?:https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/issues/\d+|(?:[A-Za-z0-9._-]+/[A-Za-z0-9._-]+)?#\d+))*""",
            )
        val LINKED_REF =
            Regex(
                """(?i)https://github\.com/([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)/issues/(\d+)|([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)?#(\d+)""",
            )
    }
}
