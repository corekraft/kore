package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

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

internal fun Layout.laneDomain(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, listOf("domain", "spendTodayUsd", "capabilities"))) return
    val domain = node.get("domain")
    if (laneRules && domain != null && !isLaneDomainSlug(domain)) {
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

internal fun Layout.laneUnassigned(
    node: JsonNode,
    path: String,
) {
    if (!fields(node, path, listOf("spendTodayUsd", "agents"))) return
    laneSpend(node.get("spendTodayUsd"), "$path.spendTodayUsd")
    each(node.get("agents"), "$path.agents") { item, itemPath -> laneAgent(item, itemPath) }
}

internal fun Layout.laneSpend(
    node: JsonNode?,
    path: String,
) {
    if (!laneRules || node == null || node.isNull) return
    if (node.isNumber && node.decimalValue().signum() >= 0) return
    errors += "$FIELD_INVALID: $path $LANE_SPEND_RULE"
}

internal fun Layout.laneCount(
    node: JsonNode?,
    path: String,
) {
    if (!laneRules || node == null) return
    if (isInteger(node) && node.decimalValue().signum() >= 0) return
    errors += "$FIELD_INVALID: $path $LANE_COUNT_RULE"
}

internal fun Layout.laneAsOf(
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

private fun isLaneDomainSlug(domain: JsonNode): Boolean =
    domain.isString && laneSlugShape.matches(domain.stringValue())
