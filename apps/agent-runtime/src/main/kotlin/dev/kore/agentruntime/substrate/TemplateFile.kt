package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.File
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val SETTING = "agent-runtime.substrate.template-file"
private const val FIELDS =
    "It gives metadata.atespace, metadata.name, resources.limits.cpuMillicores and resources.limits.memoryBytes"
private const val MILLIS_PER_VCPU = 1000L
private const val BYTES_PER_GIB = 1073741824L

fun AgentRuntimeSettings.Substrate.withTemplateFile(): AgentRuntimeSettings.Substrate {
    if (templateFile.isBlank()) return this
    val root = actorTemplateOf(File(templateFile))
    val metadata = root.path("metadata")
    val limits = root.path("resources").path("limits")
    return copy(
        atespace = agreed("atespace", atespace, metadata.path("atespace").asString("")),
        template = agreed("template", template, metadata.path("name").asString(""), field = "name"),
        vcpu = vcpuOf(limits),
        memoryGiB = memoryGiBOf(limits),
    )
}

private fun actorTemplateOf(file: File): JsonNode {
    check(file.isFile && file.canRead()) {
        "$SETTING names no readable file: $file. Mount the actor-template.json of the Substrate setup there. $FIELDS."
    }
    return try {
        JsonMapper.builder().build().readTree(file.readText())
    } catch (invalid: JacksonException) {
        throw IllegalStateException(
            "The file $file of $SETTING is no JSON. Mount the actor-template.json of the Substrate setup there. " +
                "$FIELDS.",
            invalid,
        )
    }
}

private fun vcpuOf(limits: JsonNode): Int {
    val millicores = limitOf(limits, "cpuMillicores")
    check(millicores % MILLIS_PER_VCPU == 0L) {
        "The file of $SETTING gives resources.limits.cpuMillicores as $millicores, which is not a multiple of 1000. " +
            "Write it in millicores that are a multiple of 1000."
    }
    val vcpu = millicores / MILLIS_PER_VCPU
    check(vcpu <= Int.MAX_VALUE) {
        "The file of $SETTING gives resources.limits.cpuMillicores as $millicores, which is too large. " +
            "Write it as a multiple of 1000 that is no more than ${Int.MAX_VALUE.toLong() * MILLIS_PER_VCPU}."
    }
    return vcpu.toInt()
}

private fun memoryGiBOf(limits: JsonNode): Int {
    val bytes = limitOf(limits, "memoryBytes")
    val memoryGiB = bytes / BYTES_PER_GIB
    check(memoryGiB <= Int.MAX_VALUE) {
        "The file of $SETTING gives resources.limits.memoryBytes as $bytes, which is too large. " +
            "Write it as no more than ${Int.MAX_VALUE.toLong() * BYTES_PER_GIB}."
    }
    return memoryGiB.toInt()
}

private fun limitOf(limits: JsonNode, field: String): Long {
    val name = "resources.limits.$field"
    val value = limits.path(field)
    check(!value.isMissingNode && !value.isNull) {
        "The file of $SETTING gives no $name. Run the Substrate setup again, so that the file gives $name."
    }
    check(value.isIntegralNumber && value.canConvertToLong() && value.longValue() > 0) {
        "The file of $SETTING gives $name as $value. Write $name as a positive whole number."
    }
    return value.longValue()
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
