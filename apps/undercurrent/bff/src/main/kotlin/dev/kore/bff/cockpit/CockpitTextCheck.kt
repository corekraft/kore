package dev.kore.bff.cockpit

import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode

internal const val TEXT_CHECK_FLAG = "undercurrent.cockpit-text-check"

private const val STRICTER_CHECK_FIX =
    "Remove each path, network address, local name, e-mail sign, token, owner name and long " +
        "run of letters and digits. Reword a word that starts with /, and use only an allowed " +
        "link of https://github.com/corekraft/kore/. A name holds no run of 20 or more hex " +
        "characters. The rules are in apps/undercurrent/schema/text-rules.json. Then send the " +
        "record again."

private val organisationAddress = Regex("""https://github\.com/corekraft/[\w./-]*""")
private val pathStart = Regex("""(?<![\p{L}\p{Nd}])/[\w.-]""")
private val LOGGER = LoggerFactory.getLogger(CockpitTextCheck::class.java)

internal fun failsStricterCheck(text: String): Boolean =
    pathStart.containsMatchIn(organisationAddress.replace(text, " "))

class CockpitTextCheck(
    private val onNames: () -> Set<String>,
    private val report: (String) -> Unit = { LOGGER.warn(it) },
) {
    fun isOn(): Boolean = TEXT_CHECK_FLAG in onNames()

    fun redactionOf(
        record: String,
        json: JsonNode,
    ): IngestResult.Redacted? {
        val secrets = findSecrets(json)
        if (secrets.isNotEmpty()) return IngestResult.Redacted(secrets)
        val found = refusals(record, json)
        return if (found.isEmpty()) null else IngestResult.Redacted(found, STRICTER_CHECK_FIX)
    }

    fun refusals(
        record: String,
        json: JsonNode,
    ): List<String> {
        val findings = findingsIn(json, record.substringBefore(' '))
        if (findings.isEmpty() || isOn()) {
            return findings.map { it.pointer }.distinct()
        }
        val lead = "Stricter text check, report only: ${labelOf(record)}"
        findings
            .groupingBy { fieldOf(it.pointer) to it.rule }
            .eachCount()
            .forEach { (place, count) ->
                val (field, rule) = place
                report("$lead, field $field, rule $rule, count $count.")
            }
        return emptyList()
    }

    private fun labelOf(record: String): String {
        val kind = record.substringBefore(' ')
        val name = record.removePrefix("$kind ")
        val shown = TextRules.isSlug(name) && TextRules.brokenRulesOf(name, kind).isEmpty()
        return if (kind == "lane" && !shown) kind else record
    }

    private fun fieldOf(pointer: String): String = pointer.substringAfter('/').substringBefore('/')
}
