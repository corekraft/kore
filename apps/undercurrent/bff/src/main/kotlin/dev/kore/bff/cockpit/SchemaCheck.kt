package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

object SchemaCheck {
    fun check(
        json: JsonNode,
        runAddresses: Boolean = true,
        placesOnly: Boolean = false,
        mandateValues: Boolean = true,
        laneRules: Boolean = false,
    ): List<String> =
        Layout(
                if (runAddresses) factoryRunAddressFields else emptyList(),
                placesOnly,
                mandateValues,
                laneRules,
            )
            .apply { snapshot(json) }
            .errors
}

internal fun fieldMessages(errors: List<String>): List<String> = errors.filter {
    it.startsWith("$FIELD_INVALID: ")
}

private val topLevelFields =
    listOf("schemaVersion", "observedAt", "generatedAt", "services", "plans", "changes")
private val serviceFields = listOf("name", "ideas", "features", "uptime")
private val mandateFields =
    listOf(
        "name",
        "label",
        "tickets",
        "openPulls",
        "oldestOpenPullHours",
        "lastMergedAt",
    )
private val productFields = listOf("slug", "name", "domains", "lane")
private val laneFields = listOf("working", "blocked", "spendTodayUsd", "asOf")
private val snapshotLaneFields =
    listOf(
        "schemaVersion",
        "observedAt",
        "name",
        "goal",
        "now",
        "lastActivityAt",
        "blockers",
        "asks",
        "pulls",
        "writers",
        "bench",
        "asOf",
        "silent",
    )
private val laneSubjectFields =
    listOf("schemaVersion", "kind", "product", "observedAt", "stations", "requests")
private val laneSubjectOptionalFields =
    listOf("fieldsReadAt", "currentWork", "blockers", "asks", "pullRequests")
private val laneBlockerFields = listOf("text", "sinceHours")
private val laneAskFields = listOf("text", "to")
private val lanePullFields = listOf("title", "url", "checks", "waitingOn")
private val laneWriterFields =
    listOf("name", "runtime", "state", "startedAt", "startMs", "memoryMb", "outcome")
private val laneBenchFields = listOf("row", "writers", "startMs", "memoryMb", "outcome")
private val snapshotFactoryFields =
    listOf(
        "schemaVersion",
        "observedAt",
        "main",
        "envs",
        "release",
        "owner",
        "totals",
        "asOf",
        "stale",
    )
private val factoryMainFields = listOf("state", "fullRun", "pushRun", "headSha", "checkedAt")
private val factoryMainOptionalFields = listOf("fullRunCompletedAt", "pushRunCompletedAt")
private val factoryRunAddressFields = listOf("fullRunUrl", "pushRunUrl")
private val factoryEnvFields = listOf("nonprod", "prod")
private val factoryOwnerFields = listOf("text", "url")
private val factoryTotalFields =
    listOf("openPulls", "openPullsOver2h", "merged24h", "ticketsByTier", "terminals")
private val factoryTierFields = listOf("tier", "open")
private val factoryTerminalFields = listOf("host", "live", "working")
private val releaseFields = listOf("nonprodCommit", "mainHead", "behind")
private const val FIELD_INVALID = "FIELD_INVALID"
private val commitShape = Regex("[0-9a-f]{40}")
private val ageWords = setOf("none", "unknown")
private val ideaFields =
    listOf(
        "title",
        "flag",
        "stage",
        "state",
        "blocked",
        "moneyAsk",
        "asOf",
        "subjectKey",
        "lastChange",
        "goal",
        "aliases",
        "fileGone",
        "replaces",
    )
private val featureFields =
    listOf("name", "group", "cells", "asOf", "subjectKey", "lastChange", "aliases")
private val cellFields = listOf("cell", "since", "reason")
private val uptimeFields = listOf("state", "lastRecord", "strip", "worstDay", "deploys", "asOf")

private val ideaStages = setOf("refine", "approved", "building", "merged", "outcome")
private val ideaStates =
    setOf("queued", "building", "merged-unproven", "worked", "did-not-work", "unclear")
private val cellStates = setOf("blank", "off", "ready", "active", "not-proven")
private val cellReasons = setOf("test failed", "test unclear")
private val pullChecks = setOf("passing", "failing", "running", "none")
private val writerRuntimes = setOf("host", "sandbox")
private val writerStates = setOf("working", "done", "failed", "stopped")
private val writerOutcomes = setOf("none", "merged", "sent-back", "failed")
private val uptimeStates = setOf("up", "down", "unknown", "not-measured")
private val mainStates = setOf("green", "red", "unknown")
private val environmentStates = setOf("up", "down", "unknown")
private val laneAgentStates = setOf("working", "waiting", "blocked", "silent", "done", "failed")
private val laneSlugShape = Regex("(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}")
private val laneCapabilityIdShape =
    Regex("(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}/[a-z][a-z0-9-]{0,39}")
private val laneAgentNameShape =
    Regex("(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*")
private const val LANE_NAME_MAX = 80
private const val LANE_DOMAIN_RULE =
    "must be a slug: a lower-case letter, then up to 39 lower-case letters, digits or hyphens, " +
        "with no run of 20 hex characters."
private const val LANE_ID_RULE =
    "must be two slugs joined by a slash, each slug as in a domain, with no run of 20 hex " +
        "characters and no GitHub token prefix."
private const val LANE_ID_PREFIX_RULE = "must start with the domain of its lane, then a slash."
private const val LANE_NAME_LENGTH_RULE = "must be text of 1 to $LANE_NAME_MAX characters."
private const val LANE_NAME_SHAPE_RULE =
    "must start with a letter or digit, then letters, digits, dots, underscores or hyphens, " +
        "with no run of 20 hex characters and no GitHub token prefix."
private const val LANE_SPEND_RULE = "must be a number of 0 or more, or null."
private const val LANE_COUNT_RULE = "must be a whole number of 0 or more."
private const val UTC_DATE_TIME_MAX = 80
private const val UTC_DATE_TIME_RULE =
    "must be a UTC date-time of up to $UTC_DATE_TIME_MAX characters that ends in Z, " +
        "such as 2026-12-16T08:55:00Z."

private fun Layout.lane(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, snapshotLaneFields)) return
    each(node.get("blockers"), "$path.blockers") { item, itemPath ->
        fields(item, itemPath, laneBlockerFields)
    }
    each(node.get("asks"), "$path.asks") { item, itemPath ->
        fields(item, itemPath, laneAskFields)
    }
    each(node.get("pulls"), "$path.pulls") { item, itemPath ->
        if (fields(item, itemPath, lanePullFields)) {
            word(item.get("checks"), "$itemPath.checks", pullChecks)
        }
    }
    each(node.get("writers"), "$path.writers") { item, itemPath ->
        if (fields(item, itemPath, laneWriterFields)) {
            word(item.get("runtime"), "$itemPath.runtime", writerRuntimes)
            word(item.get("state"), "$itemPath.state", writerStates)
            word(item.get("outcome"), "$itemPath.outcome", writerOutcomes)
        }
    }
    each(node.get("bench"), "$path.bench") { item, itemPath ->
        fields(item, itemPath, laneBenchFields)
    }
}

private fun Layout.product(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, productFields)) return
    node
        .get("lane")
        ?.takeUnless { it.isNull }
        ?.let { lane ->
            if (
                fields(
                    lane,
                    "$path.lane",
                    laneFields,
                    optional = listOf("domains", "unassigned"),
                )
            ) {
                laneCount(lane.get("working"), "$path.lane.working")
                laneCount(lane.get("blocked"), "$path.lane.blocked")
                laneSpend(lane.get("spendTodayUsd"), "$path.lane.spendTodayUsd")
                laneAsOf(lane.get("asOf"), "$path.lane.asOf")
                lane.get("domains")?.let {
                    each(it, "$path.lane.domains") { item, itemPath ->
                        laneDomain(item, itemPath)
                    }
                }
                lane.get("unassigned")?.let {
                    laneUnassigned(it, "$path.lane.unassigned")
                }
            }
        }
}

private fun Layout.laneDomain(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, listOf("domain", "spendTodayUsd", "capabilities"))) return
    val domain = node.get("domain")
    if (
        laneRules &&
            domain != null &&
            !(domain.isString && laneSlugShape.matches(domain.stringValue()))
    ) {
        errors += "$FIELD_INVALID: $path.domain $LANE_DOMAIN_RULE"
    }
    laneSpend(node.get("spendTodayUsd"), "$path.spendTodayUsd")
    val domainName = domain?.takeIf { it.isString }?.stringValue()
    each(node.get("capabilities"), "$path.capabilities") { item, itemPath ->
        laneCapability(item, itemPath, domainName)
    }
}

private fun Layout.laneCapability(
    node: JsonNode,
    path: String,
    domainName: String?,
) {
    if (!fields(node, path, listOf("id", "spendTodayUsd", "agents"))) return
    node.get("id")?.let { laneCapabilityId(it, "$path.id", domainName) }
    laneSpend(node.get("spendTodayUsd"), "$path.spendTodayUsd")
    each(node.get("agents"), "$path.agents") { item, itemPath -> laneAgent(item, itemPath) }
}

private fun Layout.laneCapabilityId(
    node: JsonNode,
    path: String,
    domainName: String?,
) {
    if (!laneRules) return
    val id = node.takeIf { it.isString }?.stringValue()
    if (id == null || !laneCapabilityIdShape.matches(id)) {
        errors += "$FIELD_INVALID: $path $LANE_ID_RULE"
    } else if (domainName != null && !id.startsWith("$domainName/")) {
        errors += "$FIELD_INVALID: $path $LANE_ID_PREFIX_RULE"
    }
}

private fun Layout.laneUnassigned(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, listOf("spendTodayUsd", "agents"))) return
    laneSpend(node.get("spendTodayUsd"), "$path.spendTodayUsd")
    each(node.get("agents"), "$path.agents") { item, itemPath -> laneAgent(item, itemPath) }
}

private fun Layout.laneSpend(
    node: JsonNode?,
    path: String,
) {
    if (!laneRules || node == null || node.isNull) return
    if (node.isNumber && node.decimalValue().signum() >= 0) return
    errors += "$FIELD_INVALID: $path $LANE_SPEND_RULE"
}

private fun Layout.laneCount(
    node: JsonNode?,
    path: String,
) {
    if (!laneRules || node == null) return
    if (isInteger(node) && node.decimalValue().signum() >= 0) return
    errors += "$FIELD_INVALID: $path $LANE_COUNT_RULE"
}

private fun Layout.laneAsOf(
    node: JsonNode?,
    path: String,
) {
    if (!laneRules || node == null) return
    val value = node.takeIf { it.isString }?.stringValue()
    if (value != null && value.length <= UTC_DATE_TIME_MAX && UtcDateTime.isValid(value)) return
    errors += "$FIELD_INVALID: $path $UTC_DATE_TIME_RULE"
}

private fun Layout.laneAgent(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, listOf("name", "state"))) return
    node.get("name")?.let { laneAgentName(it, "$path.name") }
    word(node.get("state"), "$path.state", laneAgentStates)
}

private fun Layout.laneAgentName(
    node: JsonNode,
    path: String,
) {
    if (!laneRules) return
    val name = node.takeIf { it.isString }?.stringValue()
    if (name == null || name.length !in 1..LANE_NAME_MAX) {
        errors += "$FIELD_INVALID: $path $LANE_NAME_LENGTH_RULE"
    } else if (!laneAgentNameShape.matches(name)) {
        errors += "$FIELD_INVALID: $path $LANE_NAME_SHAPE_RULE"
    }
}

private fun Layout.factory(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, snapshotFactoryFields)) return
    node.get("main")?.let {
        val known = factoryMainFields + factoryMainOptionalFields + runAddressFields
        if (fields(it, "$path.main", known, optional = factoryMainOptionalFields)) {
            word(it.get("state"), "$path.main.state", mainStates)
        }
    }
    node.get("envs")?.let {
        if (fields(it, "$path.envs", factoryEnvFields)) {
            factoryEnvFields.forEach { env ->
                word(it.get(env), "$path.envs.$env", environmentStates)
            }
        }
    }
    each(node.get("owner"), "$path.owner") { item, itemPath ->
        fields(item, itemPath, factoryOwnerFields)
    }
    node.get("totals")?.let { factoryTotals(it, "$path.totals") }
    node
        .get("stale")
        ?.takeUnless { it.isBoolean }
        ?.let { errors += "$path.stale is $it. It must be true or false." }
}

private fun Layout.factoryTotals(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, factoryTotalFields)) return
    each(node.get("ticketsByTier"), "$path.ticketsByTier") { item, itemPath ->
        fields(item, itemPath, factoryTierFields)
    }
    each(node.get("terminals"), "$path.terminals") { item, itemPath ->
        fields(item, itemPath, factoryTerminalFields)
    }
}

private fun leftOutRefusal(
    json: JsonNode,
    name: String,
    errors: MutableList<String>,
) {
    json.get(name)?.let {
        if (!(it.isInt && it.intValue() >= 1)) {
            errors += "snapshot.$name is $it. It must be a whole number of 1 or more."
        }
    }
}

private class Layout(
    val runAddressFields: List<String>,
    private val placesOnly: Boolean,
    val mandateValues: Boolean,
    val laneRules: Boolean,
) {
    val errors = mutableListOf<String>()

    fun snapshot(json: JsonNode) {
        if (
            !fields(
                json,
                "snapshot",
                topLevelFields,
                optional =
                    listOf(
                        "mandates",
                        "products",
                        "lanes",
                        "lanesLeftOut",
                        "factory",
                        "laneSubjects",
                        "laneSubjectsLeftOut",
                    ),
            )
        ) {
            return
        }
        json.get("schemaVersion")?.let {
            if (!(it.isInt && it.intValue() == 1)) {
                errors += "snapshot.schemaVersion is $it. It must be the integer 1."
            }
        }
        each(json.get("services"), "snapshot.services") { node, path -> service(node, path) }
        each(json.get("lanes"), "snapshot.lanes") { node, path -> lane(node, path) }
        leftOutRefusal(json, "laneSubjectsLeftOut", errors)
        each(json.get("laneSubjects"), "snapshot.laneSubjects") { node, path ->
            fields(node, path, laneSubjectFields, optional = laneSubjectOptionalFields)
        }
        json.get("factory")?.let { factory(it, "snapshot.factory") }
        leftOutRefusal(json, "lanesLeftOut", errors)
        val mandatesFrom = errors.size
        Mandates(this, mandateValues).section(json.get("mandates"))
        if (mandateValues) markFieldInvalid(errors, mandatesFrom)
        each(json.get("products"), "snapshot.products") { node, path -> product(node, path) }
    }

    private fun markFieldInvalid(
        errors: MutableList<String>,
        from: Int,
    ) {
        for (index in from until errors.size) errors[index] = "$FIELD_INVALID: ${errors[index]}"
    }

    private fun service(
        node: JsonNode,
        path: String,
    ) {
        if (!fields(node, path, serviceFields, optional = listOf("domain"))) return
        each(node.get("ideas"), "$path.ideas") { item, itemPath -> idea(item, itemPath) }
        each(node.get("features"), "$path.features") { item, itemPath -> feature(item, itemPath) }
        eachEnv(node.get("uptime"), "$path.uptime") { item, itemPath -> uptime(item, itemPath) }
    }

    private fun idea(
        node: JsonNode,
        path: String,
    ) {
        if (!fields(node, path, ideaFields)) return
        word(node.get("stage"), "$path.stage", ideaStages)
        word(node.get("state"), "$path.state", ideaStates)
    }

    private fun feature(
        node: JsonNode,
        path: String,
    ) {
        if (!fields(node, path, featureFields)) return
        eachEnv(node.get("cells"), "$path.cells") { item, itemPath -> cell(item, itemPath) }
    }

    private fun cell(
        node: JsonNode,
        path: String,
    ) {
        if (!fields(node, path, cellFields)) return
        word(node.get("cell"), "$path.cell", cellStates)
        word(node.get("reason"), "$path.reason", cellReasons, nullable = true)
    }

    private fun uptime(
        node: JsonNode,
        path: String,
    ) {
        if (!fields(node, path, uptimeFields)) return
        word(node.get("state"), "$path.state", uptimeStates)
    }

    fun fields(
        node: JsonNode?,
        path: String,
        known: List<String>,
        optional: List<String> = emptyList(),
        showNames: Boolean = true,
    ): Boolean {
        if (node == null || !node.isObject) {
            errors += "$path must be a JSON object."
            return false
        }
        known
            .filterNot { it in optional }
            .filterNot { node.has(it) }
            .forEach {
                errors += "$path is missing the required field `$it`."
            }
        val names = known + optional
        val unknown = node.properties().map { it.key }.filterNot { it in names }
        val allowed = "The layout allows: ${names.joinToString()}."
        if (placesOnly) {
            if (unknown.isNotEmpty()) {
                errors +=
                    "$path has an unknown field. Remove each field that the layout does not name. " +
                        allowed
            }
        } else {
            unknown.forEach {
                val what =
                    if (showNames) {
                        "an unknown field `$it`"
                    } else {
                        "an unknown field whose name is not shown"
                    }
                errors += "$path has $what. $allowed"
            }
        }
        return true
    }

    fun each(
        node: JsonNode?,
        path: String,
        check: (JsonNode, String) -> Unit,
    ) {
        if (node == null) return
        if (!node.isArray) {
            errors += "$path must be an array."
            return
        }
        node.forEachIndexed { index, item -> check(item, "$path[$index]") }
    }

    private fun eachEnv(
        node: JsonNode?,
        path: String,
        check: (JsonNode, String) -> Unit,
    ) {
        if (node == null) return
        if (!node.isObject) {
            errors += "$path must be an object keyed by environment."
            return
        }
        node.properties().forEachIndexed { index, (env, value) ->
            val shown = if (!placesOnly || TextRules.isSlug(env)) env else "<key ${index + 1}>"
            check(value, "$path.$shown")
        }
    }

    fun word(
        node: JsonNode?,
        path: String,
        allowed: Set<String>,
        nullable: Boolean = false,
    ) {
        if (node == null) return
        if (node.isNull) {
            if (!nullable) {
                errors += "$path must not be null. Use one of: ${allowed.joinToString()}."
            }
            return
        }
        if (!node.isString || node.stringValue() !in allowed) {
            errors += "$path is $node. Use one of: ${allowed.joinToString()}."
        }
    }
}

private class Mandates(
    private val layout: Layout,
    private val values: Boolean,
) {
    fun section(node: JsonNode?) {
        layout.each(node, "snapshot.mandates") { item, path -> mandate(item, path) }
    }

    private fun mandate(
        node: JsonNode,
        path: String,
    ) {
        val optional = listOf("release")
        if (!layout.fields(node, path, mandateFields, optional, showNames = false)) return
        node.get("tickets")?.let { tickets(it, "$path.tickets") }
        node.get("release")?.let { release(it, "$path.release") }
        if (!values) return
        node.get("name")?.let { text(it, "$path.name") }
        node.get("label")?.let { text(it, "$path.label") }
        node.get("openPulls")?.let { count(it, "$path.openPulls") }
        node.get("oldestOpenPullHours")?.let { age(it, "$path.oldestOpenPullHours") }
        node.get("lastMergedAt")?.let { mergedAt(it, "$path.lastMergedAt") }
    }

    private fun tickets(
        node: JsonNode,
        path: String,
    ) {
        if (!layout.fields(node, path, listOf("closed", "total"), showNames = false)) return
        if (!values) return
        node.get("closed")?.let { count(it, "$path.closed") }
        node.get("total")?.let { count(it, "$path.total") }
    }

    private fun release(
        node: JsonNode,
        path: String,
    ) {
        if (!layout.fields(node, path, releaseFields, showNames = false)) return
        if (!values) return
        node.get("nonprodCommit")?.let { commit(it, "$path.nonprodCommit") }
        node.get("mainHead")?.let { commit(it, "$path.mainHead") }
        node.get("behind")?.let { behind(it, "$path.behind") }
    }

    private fun text(
        node: JsonNode,
        path: String,
    ) {
        if (node.isString && node.stringValue().length in 1..TEXT_MAX) return
        layout.errors += "$path must be text of 1 to $TEXT_MAX characters."
    }

    private fun count(
        node: JsonNode,
        path: String,
    ) {
        if (node.isString && node.stringValue() == "unknown") return
        if (!isWholeNumber(node)) {
            layout.errors += "$path must be a whole number of 0 or more, or the word `unknown`."
        }
    }

    private fun age(
        node: JsonNode,
        path: String,
    ) {
        if (node.isString && node.stringValue() in ageWords) return
        if (!isWholeNumber(node)) {
            layout.errors +=
                "$path must be a whole number of hours of 0 or more, or the word `none` or " +
                    "`unknown`."
        }
    }

    private fun mergedAt(
        node: JsonNode,
        path: String,
    ) {
        if (node.isString && node.stringValue() in ageWords) return
        if (!(node.isString && UtcDateTime.isValid(node.stringValue()))) {
            layout.errors +=
                "$path must be a UTC time that ends in Z, or the word `none` or `unknown`."
        }
    }

    private fun commit(
        node: JsonNode,
        path: String,
    ) {
        if (node.isString && node.stringValue() == "unknown") return
        if (node.isString && commitShape.matches(node.stringValue())) return
        layout.errors +=
            "$path must be a commit of 40 lower-case hexadecimal characters, " +
                "or the word `unknown`."
    }

    private fun behind(
        node: JsonNode,
        path: String,
    ) {
        if (node.isBoolean || (node.isString && node.stringValue() == "unknown")) return
        layout.errors += "$path must be true, false or the word `unknown`."
    }
}

private fun isWholeNumber(node: JsonNode): Boolean =
    isInteger(node) && node.decimalValue().signum() >= 0
