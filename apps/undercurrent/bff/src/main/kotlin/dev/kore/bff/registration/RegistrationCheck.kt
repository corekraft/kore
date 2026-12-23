package dev.kore.bff.registration

import dev.kore.bff.cockpit.escapePointerToken
import dev.kore.bff.cockpit.findSecrets
import dev.kore.bff.cockpit.slugShape
import dev.kore.bff.records.SubjectKind
import tools.jackson.databind.JsonNode

data class RegistrationRefusal(val pointer: String, val rule: String)

private val emailShape = Regex("""[^\s@]+@[^\s@]+\.[^\s@]+""")
private val ipv4Shape = Regex("""\b\d{1,3}(?:\.\d{1,3}){3}\b""")

object RegistrationCheck {
    fun check(json: JsonNode): List<RegistrationRefusal> {
        if (!json.isObject) return listOf(RegistrationRefusal("", "report-is-an-object"))
        return shapeRefusals(json) +
            findSecrets(json).map { RegistrationRefusal(it, "no-secret-in-report") } +
            findAddresses(json).map { RegistrationRefusal(it, "no-address-or-email-in-report") }
    }

    private fun shapeRefusals(json: JsonNode): List<RegistrationRefusal> = buildList {
        val kind = json.get("kind")?.takeIf { it.isString }?.asString()
        if (kind == null || SubjectKind.entries.none { it.onClosedList && it.wire == kind }) {
            add(RegistrationRefusal("/kind", "subject-kind-closed-list"))
        }
        val product = json.get("product")?.takeIf { it.isString }?.asString()
        if (product == null || !slugShape.matches(product)) {
            add(RegistrationRefusal("/product", "product-slug"))
        }
        if (json.get("observedAt")?.isString != true) {
            add(RegistrationRefusal("/observedAt", "observed-at-text"))
        }
        if (json.get("schemaVersion")?.isIntegralNumber != true) {
            add(RegistrationRefusal("/schemaVersion", "schema-version-integer"))
        }
    }

    private fun findAddresses(node: JsonNode): List<String> {
        val found = mutableListOf<String>()
        collectAddresses(node, "", found)
        return found
    }

    private fun collectAddresses(node: JsonNode, pointer: String, found: MutableList<String>) {
        when {
            node.isString -> {
                val text = node.asString()
                if (emailShape.containsMatchIn(text) || ipv4Shape.containsMatchIn(text)) {
                    found += pointer
                }
            }

            node.isObject -> {
                for (property in node.properties()) {
                    collectAddresses(
                        property.value,
                        pointer + "/" + escapePointerToken(property.key),
                        found,
                    )
                }
            }

            node.isArray -> {
                node.forEachIndexed { index, child ->
                    collectAddresses(child, "$pointer/$index", found)
                }
            }
        }
    }
}
