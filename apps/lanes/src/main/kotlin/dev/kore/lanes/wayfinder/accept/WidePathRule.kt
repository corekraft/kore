package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody
import org.springframework.stereotype.Component

@Component
class WidePathRule : AcceptRule {
    override fun refusalOf(slice: SliceText): ErrorBody? {
        val wide = slice.files.filter(::isWidePath)
        if (wide.isEmpty()) return null
        val names = wide.joinToString(", ") { "`$it`" }
        return ErrorBody(
            "wide-path",
            "The slice names wide paths: $names. Lanes refuses a folder of the first or second level, the path `.`, and any path with a `..` part, because one slice cannot own a whole folder.",
            "Replace each wide path with the files that the slice changes, such as `apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/accept/WidePathRule.kt`, then send the call again with those paths in the field `files`.",
        )
    }
}

private fun isWidePath(path: String): Boolean {
    val parts = path.split("/")
    if (parts.contains("..")) return true
    val named = parts.filter { it.isNotEmpty() && it != "." }
    if (named.isEmpty()) return true
    return named.size <= 2 && !isFileName(named.last())
}

private fun isFileName(name: String): Boolean = name.lastIndexOf('.') > 0
