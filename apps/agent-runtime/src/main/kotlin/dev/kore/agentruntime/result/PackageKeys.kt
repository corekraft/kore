package dev.kore.agentruntime.result

import tools.jackson.core.JacksonException
import tools.jackson.databind.DeserializationFeature
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal object PackageKeys {
    private val mapper = JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build()
    private val keysThatRun =
        listOf(
            "/lint-staged",
            "/commitlint",
            "/scripts/prepare",
            "/scripts/preinstall",
            "/scripts/install",
            "/scripts/postinstall",
            "/scripts/prepublish",
            "/scripts/preprepare",
            "/scripts/postprepare",
            "/scripts/dependencies",
        )

    fun runMore(
        file: WrittenFile,
        before: ByteArray?,
    ): Boolean {
        if (file.path.substringAfterLast('/').lowercase() != "package.json") return false
        val after = objectOf(file.content) ?: return true
        val old = before?.let(::objectOf)
        return keysThatRun.any { key ->
            val value = after.at(key)
            !value.isMissingNode && value != old?.at(key)
        }
    }

    private fun objectOf(content: ByteArray): JsonNode? =
        try {
            mapper.readTree(content).takeIf { it.isObject }
        } catch (_: JacksonException) {
            null
        }
}
