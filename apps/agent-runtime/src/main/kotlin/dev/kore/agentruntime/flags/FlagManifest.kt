package dev.kore.agentruntime.flags

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class FlagManifest private constructor(private val defaults: Map<String, Boolean>) : FlagSource {
    val names: Set<String> = defaults.keys

    override fun isOn(flag: String, subject: String): Boolean = defaults[flag] ?: false

    fun states(): String = defaults.entries.joinToString { (name, on) -> "$name=${if (on) "on" else "off"}" }

    fun requireCallerCheck() = check(defaults[SANDBOX_API] != true || defaults[CALLER_TOKENS] == true) {
        "The flag $SANDBOX_API is on and the flag $CALLER_TOKENS is off, so the service would refuse each start, " +
            "because it cannot tell who calls. Turn $CALLER_TOKENS on in the flag file, or turn $SANDBOX_API off."
    }

    fun overriddenBy(file: Path): FlagManifest {
        val shape = "The flag file $file of agent-runtime.flags-file is not an object of flags. Write it as " +
            "{\"flags\":{\"<name of a flag>\":false}}."
        val flags = try {
            JsonMapper.builder().build().readTree(Files.readString(file)).path("flags")
        } catch (unreadable: IOException) {
            throw IllegalStateException(
                "The flag file $file of agent-runtime.flags-file cannot be read. Mount the flag file of the " +
                    "environment there, or leave agent-runtime.flags-file empty to use the defaults of flags.yaml.",
                unreadable,
            )
        } catch (invalid: JacksonException) {
            throw IllegalStateException(shape, invalid)
        }
        check(flags.isObject) { shape }
        val entries = flags.properties().toList()
        entries.forEach { (name, value) ->
            check(value.isBoolean) {
                "The flag file $file gives $name a value that is not true or false. Set it to true or false."
            }
        }
        val known = entries.filter { (name, _) -> name in names }.associate { (name, value) -> name to value.booleanValue() }
        val unknown = entries.filter { (name, _) -> name !in names }.map { (name, _) -> name }
        val result = FlagManifest(defaults + known)
        if (unknown.isNotEmpty()) {
            if (result.isOn(UNKNOWN_FLAGS_WARN, CLUSTER_SUBJECT)) {
                unknown.forEach { name ->
                    log.warn(
                        "The flag file {} names {}, which the service does not have. Remove {} from the file, or " +
                            "update the service image that reads it. The service ignores the value.",
                        file,
                        name,
                        name,
                    )
                }
            } else {
                val name = unknown.first()
                throw IllegalStateException(
                    "The flag file $file names $name, which the service does not have. Remove it, or use one of " +
                        "${names.joinToString()}.",
                )
            }
        }
        return result
    }

    companion object {
        private val log = LoggerFactory.getLogger(FlagManifest::class.java)
        private const val RESOURCE = "/flags.yaml"

        fun bundled(): FlagManifest {
            val file = FlagManifest::class.java.getResourceAsStream(RESOURCE) ?: error(
                "flags.yaml is not on the classpath. Check that build.gradle.kts copies flags.yaml in processResources.",
            )
            return parse(file.use { it.readBytes().decodeToString() })
        }

        fun parse(text: String): FlagManifest {
            val flags = JsonMapper.builder().build().readTree(text).path("flags")
            check(flags.isArray) { "flags.yaml has no list \"flags\". Write the file in JSON syntax, with the list \"flags\"." }
            return FlagManifest(flags.values().associate { nameOf(it) to defaultOf(it) })
        }

        private fun nameOf(flag: JsonNode): String = flag.path("name").let {
            check(it.isString) { "flags.yaml has a flag with no \"name\". Give each flag a name that is a string." }
            it.asString()
        }

        private fun defaultOf(flag: JsonNode): Boolean = flag.path("default").let {
            check(it.isBoolean) { "flags.yaml gives the flag ${nameOf(flag)} no \"default\" of true or false. Add it." }
            it.booleanValue()
        }
    }
}
