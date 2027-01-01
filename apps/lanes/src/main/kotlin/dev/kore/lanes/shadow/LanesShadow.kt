package dev.kore.lanes.shadow

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import kotlin.system.exitProcess

data class ShadowClaim(val leaf: Int, val sandbox: String)

fun interface BdClaimReader { fun openClaims(): List<ShadowClaim> }

fun interface ClaimsApiClient { fun openClaims(): List<ShadowClaim> }

class ShadowRefusal(message: String) : RuntimeException(message)

fun parseExplainedDifferences(text: String): Map<Int, String> {
    val explained = linkedMapOf<Int, String>()
    text.lineSequence().forEachIndexed { index, raw ->
        val line = raw.trim()
        if (line.isEmpty() || line.startsWith("#")) return@forEachIndexed
        val lineNo = index + 1
        val match = EXPLAINED_LINE.matchEntire(line)
            ?: throw ShadowRefusal("Line $lineNo of the explained differences is not a leaf number and a reason. Write the leaf number, a space, then the reason, such as `13 a reason`, then rerun lanes-shadow.")
        val leaf = match.groupValues[1].toIntOrNull()?.takeIf { it > 0 }
            ?: throw ShadowRefusal("Line $lineNo of the explained differences names the leaf `${match.groupValues[1]}`. Write a positive leaf number, then a space and the reason, then rerun lanes-shadow.")
        val reason = match.groupValues[2].trim()
        if (reason.isEmpty()) throw ShadowRefusal("Line $lineNo of the explained differences names leaf $leaf and has no reason. Add the reason after the leaf number, then rerun lanes-shadow.")
        if (explained.containsKey(leaf)) throw ShadowRefusal("Leaf $leaf is listed more than once in the explained differences. Keep one line for each explained leaf, then rerun lanes-shadow.")
        explained[leaf] = reason
    }
    return explained
}

fun readExplainedDifferences(path: Path, readFile: (Path) -> String = Files::readString): Map<Int, String> =
    try {
        parseExplainedDifferences(readFile(path))
    } catch (failure: IOException) {
        throw ShadowRefusal("The explained differences file $path could not be read. Check its path and that it is readable, then rerun lanes-shadow.")
    }

fun lanesShadow(
    bd: BdClaimReader,
    api: ClaimsApiClient,
    explained: Map<Int, String> = emptyMap(),
    out: (String) -> Unit = ::println,
): Int {
    val bdByLeaf = byLeaf(bd.openClaims(), "bd")
    val apiByLeaf = byLeaf(api.openClaims(), "the claims API")
    val lines = mutableListOf<String>()
    var hasUnexplained = false
    for (leaf in (bdByLeaf.keys + apiByLeaf.keys).sorted()) {
        val bdClaim = bdByLeaf[leaf]
        val apiClaim = apiByLeaf[leaf]
        if (bdClaim != null && apiClaim != null && bdClaim.sandbox == apiClaim.sandbox) continue
        if (explained.containsKey(leaf)) {
            lines.add("explained $leaf")
            continue
        }
        hasUnexplained = true
        when {
            bdClaim != null && apiClaim == null -> lines.add("only-in-bd $leaf ${bdClaim.sandbox}")
            bdClaim == null && apiClaim != null -> lines.add("only-in-api $leaf ${apiClaim.sandbox}")
            bdClaim != null && apiClaim != null -> lines.add("different-sandbox $leaf ${bdClaim.sandbox} ${apiClaim.sandbox}")
        }
    }
    if (lines.isEmpty()) {
        out("no differences")
        return 0
    }
    lines.forEach(out)
    return if (hasUnexplained) 1 else 0
}

fun main(args: Array<String>) {
    try {
        val settings = parseShadowArguments(args.toList(), System::getenv)
        val token = try {
            Files.readString(settings.tokenFile).trim()
        } catch (failure: IOException) {
            throw ShadowRefusal("The token file ${settings.tokenFile} could not be read. Check its path and that it is readable, then rerun lanes-shadow.")
        }
        if (token.isBlank()) throw ShadowRefusal("The token file ${settings.tokenFile} is empty. Write the claims API token to it, then rerun lanes-shadow.")
        val explained = settings.explainedFile?.let { readExplainedDifferences(it) } ?: emptyMap()
        exitProcess(lanesShadow(BdCommandClaimReader(settings.bdDatabase), HttpClaimsApiClient(settings.apiBase, token), explained))
    } catch (failure: ShadowRefusal) {
        System.err.println("lanes-shadow: ${failure.message}")
        exitProcess(2)
    }
}

private fun byLeaf(claims: List<ShadowClaim>, side: String): Map<Int, ShadowClaim> {
    val byLeaf = linkedMapOf<Int, ShadowClaim>()
    for (claim in claims) {
        if (byLeaf.containsKey(claim.leaf)) throw ShadowRefusal("$side holds more than one open claim for leaf ${claim.leaf}. Keep one open claim for each leaf, then rerun lanes-shadow.")
        byLeaf[claim.leaf] = claim
    }
    return byLeaf
}

private val EXPLAINED_LINE = Regex("""^(\d+)(?:\s*[:=]\s*|\s+)(.+)$""")
