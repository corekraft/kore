package dev.kore.lanes.rules

import java.io.File

interface RuleFiles {
    fun names(): List<String>

    fun read(name: String): String
}

class DirectoryRuleFiles(private val folder: File) : RuleFiles {
    override fun names(): List<String> = folder.list()?.toList().orEmpty()

    override fun read(name: String): String = File(folder, name).readText()
}
