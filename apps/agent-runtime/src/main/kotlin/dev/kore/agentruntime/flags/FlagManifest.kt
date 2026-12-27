package dev.kore.agentruntime.flags

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class FlagManifest private constructor(private val defaults: Map<String, Boolean>) : FlagSource {
    val names: Set<String> = defaults.keys

    override fun isOn(flag: String, subject: String): Boolean = defaults[flag] ?: false

    companion object {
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
