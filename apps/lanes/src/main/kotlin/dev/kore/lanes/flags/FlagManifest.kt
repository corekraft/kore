package dev.kore.lanes.flags

import tools.jackson.databind.json.JsonMapper

class FlagManifest private constructor(private val defaults: Map<String, Boolean>) {
    val names: List<String> = defaults.keys.toList()

    fun declares(flagName: String): Boolean = flagName in defaults

    fun defaultState(flagName: String): Boolean = defaults[flagName] ?: false

    companion object {
        private const val RESOURCE = "/flags.yaml"
        private val REQUIRED_FIELDS =
            listOf("name", "default", "owner", "safetyPattern", "expiry", "rollout")

        fun bundled(): FlagManifest {
            val text =
                FlagManifest::class.java.getResourceAsStream(RESOURCE)?.use {
                    it.readBytes().decodeToString()
                }
                    ?: error(
                        "flags.yaml is not on the classpath. Check that apps/lanes/build.gradle.kts copies apps/lanes/flags.yaml in processResources"
                    )
            return parse(text)
        }

        fun parse(text: String): FlagManifest {
            val flags = JsonMapper.builder().build().readTree(text).get("flags")
            if (flags == null || !flags.isArray) {
                error(
                    "flags.yaml must hold a \"flags\" list. Write the file in JSON syntax, as undercurrent's flags.yaml does"
                )
            }
            val defaults = linkedMapOf<String, Boolean>()
            for (flag in flags) {
                val name = flag.get("name")
                if (name == null || !name.isString) {
                    error("every flag in flags.yaml needs a \"name\" that is a string")
                }
                for (field in REQUIRED_FIELDS) {
                    if (flag.get(field) == null) {
                        error(
                            "flag \"${name.asString()}\" in flags.yaml has no \"$field\". Give each flag the six fields: ${REQUIRED_FIELDS.joinToString(", ")}"
                        )
                    }
                }
                val flagName = name.asString()
                if (flagName in defaults) {
                    error("flag \"$flagName\" is declared twice in flags.yaml. Keep one entry for it")
                }
                defaults[flagName] = flag.get("default").booleanValue()
            }
            return FlagManifest(defaults)
        }
    }
}
