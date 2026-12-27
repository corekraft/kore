package dev.kore.lanes.push

import tools.jackson.databind.json.JsonMapper
import java.math.BigInteger
import java.nio.file.Files
import java.nio.file.Path

object LaneSubjectSchemaCheck {
    private const val SCHEMA_PATH = "api/lane-subject.schema.json"
    private val mapper: JsonMapper = JsonMapper.builder().build()
    private val schema: Map<String, Any?> = parse(Files.readString(Path.of(SCHEMA_PATH)))
    private val checked = setOf("\$ref", "type", "enum", "pattern", "minLength", "maxLength", "minimum", "required", "dependentRequired", "properties", "additionalProperties", "items", "maxItems")
    private val ignored = setOf("\$schema", "title", "description", "\$defs", "x-maxFileBytes")

    fun problems(body: String): List<String> {
        val limit = schema["x-maxFileBytes"] as Int
        val sizeProblems = if (body.toByteArray(Charsets.UTF_8).size > limit) listOf("\$ is larger than the schema's limit of $limit bytes.") else emptyList()
        return sizeProblems + check(parse(body), schema, "\$")
    }

    private fun check(value: Any?, rule: Map<String, Any?>, path: String): List<String> {
        val unknown = rule.keys.firstOrNull { it !in checked && it !in ignored }
        require(unknown == null) {
            "The schema keyword $unknown at $path is not checked here. Add it to LaneSubjectSchemaCheck or remove it from the schema."
        }
        val found = mutableListOf<String>()
        (rule["\$ref"] as String?)?.let { found += check(value, definition(it), path) }
        val types = rule["type"]?.let { if (it is List<*>) it.map { type -> type as String } else listOf(it as String) }
        if (types != null && types.none { matches(value, it) }) {
            return found + "$path has a type that the schema does not allow."
        }
        (rule["enum"] as List<*>?)?.let { if (value !in it) found += "$path is not one of the values the schema allows." }
        if (value is String) found += stringProblems(value, rule, path)
        if (value is Number) {
            (rule["minimum"] as Int?)?.let { if (value.toLong() < it) found += "$path is below the minimum." }
        }
        if (value is Map<*, *>) found += objectProblems(value as Map<String, Any?>, rule, path)
        if (value is List<*>) found += arrayProblems(value, rule, path)
        return found
    }

    private fun stringProblems(value: String, rule: Map<String, Any?>, path: String): List<String> {
        val found = mutableListOf<String>()
        (rule["minLength"] as Int?)?.let { if (value.length < it) found += "$path is shorter than the schema allows." }
        (rule["maxLength"] as Int?)?.let { if (value.length > it) found += "$path is longer than the schema allows." }
        (rule["pattern"] as String?)?.let { if (!Regex(it).containsMatchIn(value)) found += "$path does not match the pattern of the schema." }
        return found
    }

    private fun objectProblems(value: Map<String, Any?>, rule: Map<String, Any?>, path: String): List<String> {
        val found = mutableListOf<String>()
        (rule["required"] as List<*>?)?.forEach { if (it !in value) found += "$path lacks the field $it." }
        @Suppress("UNCHECKED_CAST")
        val dependent = rule["dependentRequired"] as Map<String, List<String>>?
        dependent?.forEach { (trigger, needed) ->
            if (trigger in value) {
                needed.forEach { if (it !in value) found += "$path lacks the field $it, which the schema requires when the field $trigger is present." }
            }
        }
        @Suppress("UNCHECKED_CAST")
        val properties = rule["properties"] as Map<String, Map<String, Any?>>?
        value.forEach { (key, child) ->
            val childRule = properties?.get(key)
            when {
                childRule != null -> found += check(child, childRule, "$path.$key")
                rule["additionalProperties"] == false -> found += "$path has the field $key, which the schema does not list."
            }
        }
        return found
    }

    private fun arrayProblems(value: List<*>, rule: Map<String, Any?>, path: String): List<String> {
        val found = mutableListOf<String>()
        (rule["maxItems"] as Int?)?.let { if (value.size > it) found += "$path holds more items than the schema allows." }
        @Suppress("UNCHECKED_CAST")
        val items = rule["items"] as Map<String, Any?>?
        if (items != null) value.forEachIndexed { index, child -> found += check(child, items, "$path[$index]") }
        return found
    }

    private fun matches(value: Any?, type: String): Boolean =
        when (type) {
            "null" -> value == null
            "string" -> value is String
            "object" -> value is Map<*, *>
            "array" -> value is List<*>
            "integer" -> value is Int || value is Long || value is BigInteger
            else -> throw IllegalArgumentException("The schema type $type is not checked here. Add it to LaneSubjectSchemaCheck.")
        }

    @Suppress("UNCHECKED_CAST")
    private fun definition(ref: String): Map<String, Any?> {
        val name = ref.removePrefix("#/\$defs/")
        val definitions = schema["\$defs"] as Map<String, Map<String, Any?>>
        return checkNotNull(definitions[name]) { "The schema has no definition named $name. Check the reference $ref." }
    }

    @Suppress("UNCHECKED_CAST")
    private fun parse(text: String): Map<String, Any?> = mapper.readValue(text, Any::class.java) as Map<String, Any?>
}
