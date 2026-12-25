package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.File
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val SETTING = "agent-runtime.substrate.template-file"
private const val FIELDS = "It gives metadata.atespace and metadata.name"

fun AgentRuntimeSettings.Substrate.withTemplateFile(): AgentRuntimeSettings.Substrate {
    if (templateFile.isBlank()) return this
    val metadata = metadataOf(File(templateFile))
    return copy(
        atespace = agreed("atespace", atespace, metadata.path("atespace").asString("")),
        template = agreed("template", template, metadata.path("name").asString(""), field = "name"),
    )
}

private fun metadataOf(file: File): JsonNode {
    check(file.isFile && file.canRead()) {
        "$SETTING names no readable file: $file. Mount the actor-template.json of the Substrate setup there. $FIELDS."
    }
    return try {
        JsonMapper.builder().build().readTree(file.readText()).path("metadata")
    } catch (invalid: JacksonException) {
        throw IllegalStateException(
            "The file $file of $SETTING is no JSON. Mount the actor-template.json of the Substrate setup there. " +
                "$FIELDS.",
            invalid,
        )
    }
}

private fun agreed(setting: String, stated: String, inFile: String, field: String = setting): String {
    check(inFile.isNotBlank()) {
        "The file of $SETTING gives no metadata.$field. Run the Substrate setup again, so that the file gives it."
    }
    check(stated.isBlank() || stated == inFile) {
        "agent-runtime.substrate.$setting is $stated and the file of $SETTING gives $inFile. " +
            "Remove agent-runtime.substrate.$setting, or make the two the same."
    }
    return inFile
}
