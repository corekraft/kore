package dev.kore.bff.registration

import dev.kore.bff.cockpit.containsRedaction
import dev.kore.bff.cockpit.escapePointerToken
import dev.kore.bff.cockpit.slugShape
import java.time.OffsetDateTime
import tools.jackson.databind.JsonNode

data class RegistrationRefusal(
    val pointer: String,
    val rule: String,
)

internal val REGISTRATION_FIELDS = setOf("schemaVersion", "kind", "product", "observedAt")
private const val REGISTRATION_KIND = "lane"
private const val SCHEMA_VERSION_MAX = 1000
private const val FIRST_PRINTABLE_CHARACTER = 0x20

private val emailShape = Regex("""[^\s@]+@[^\s@]+\.[^\s@]+""")
private val ipv4Shape = Regex("""\b\d{1,3}(?:\.\d{1,3}){3}\b""")
private val ipv6Shape = Regex("""(?i)(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|[0-9a-f:]*::[0-9a-f:]*""")
private val jwtShape = Regex("""eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+""")
private val tokenPrefixes = listOf("ghs_", "gho_", "ghu_", "ghr_", "hvs.", "hvb.")

object RegistrationCheck {
    fun check(json: JsonNode): List<RegistrationRefusal> {
        if (!json.isObject) return listOf(RegistrationRefusal("", "report-is-an-object"))
        return unknownFields(json) + shapeRefusals(json) + textRefusals(json, "")
    }

    private fun unknownFields(json: JsonNode): List<RegistrationRefusal> =
        if (json.properties().any { it.key !in REGISTRATION_FIELDS }) {
            listOf(RegistrationRefusal("", "unknown-field"))
        } else {
            emptyList()
        }

    private fun shapeRefusals(json: JsonNode): List<RegistrationRefusal> = buildList {
        val kind = json.get("kind")?.takeIf { it.isString }?.asString()
        if (kind != REGISTRATION_KIND) add(RegistrationRefusal("/kind", "kind-is-lane"))
        val product = json.get("product")?.takeIf { it.isString }?.asString()
        if (product == null || !slugShape.matches(product)) {
            add(RegistrationRefusal("/product", "product-slug"))
        }
        val observed = json.get("observedAt")?.takeIf { it.isString }?.asString()
        if (observed == null || runCatching { OffsetDateTime.parse(observed) }.isFailure) {
            add(RegistrationRefusal("/observedAt", "observed-at-rfc3339"))
        }
        val schema = json.get("schemaVersion")
        if (schema == null || !schema.isInt || schema.asInt() !in 1..SCHEMA_VERSION_MAX) {
            add(RegistrationRefusal("/schemaVersion", "schema-version-range"))
        }
    }

    private fun textRefusals(
        node: JsonNode,
        pointer: String,
    ): List<RegistrationRefusal> =
        when {
            node.isString -> {
                listOfNotNull(textRule(node.asString())?.let { RegistrationRefusal(pointer, it) })
            }

            node.isObject -> {
                node.properties().flatMap { property ->
                    val holder =
                        listOfNotNull(
                            textRule(property.key)?.let { RegistrationRefusal(pointer, it) }
                        )
                    val child = pointer + "/" + escapePointerToken(property.key)
                    holder + textRefusals(property.value, child)
                }
            }

            node.isArray -> {
                node.mapIndexed { index, child -> textRefusals(child, "$pointer/$index") }.flatten()
            }

            else -> {
                emptyList()
            }
        }

    private fun textRule(text: String): String? =
        when {
            text.any { it.code < FIRST_PRINTABLE_CHARACTER } -> {
                "no-control-character"
            }

            containsRedaction(text) -> {
                "no-secret-in-report"
            }

            jwtShape.containsMatchIn(text) || tokenPrefixes.any { text.contains(it) } -> {
                "no-token-in-report"
            }

            emailShape.containsMatchIn(text) ||
                ipv4Shape.containsMatchIn(text) ||
                ipv6Shape.containsMatchIn(text) -> {
                "no-address-or-email-in-report"
            }

            else -> {
                null
            }
        }
}
