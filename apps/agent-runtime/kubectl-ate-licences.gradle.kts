import java.security.MessageDigest

val kubectlAteCommit = "16a64bfcacc70d0c151d3a4be810fe87632f34a5"
val kubectlAteLicencesSha256 =
    "e709132b92760d7e7be94fb4ddcb4a0dc882f1b1aa78d0e0ef106874df838a9d"
val kubectlAteGoVersion = "go1.27.5"
val goLicenceSha256 =
    "911f8f5782931320f5b8d1160a76365b83aea6447ee6c04fa6d5591467db9dad"
val kubectlAteSourceArchive = providers.gradleProperty("kubectlAteSourceArchive").getOrElse(
    "https://codeload.github.com/agent-substrate/substrate/tar.gz/$kubectlAteCommit",
)
val goLicenceSource = providers.gradleProperty("goLicenceSource").getOrElse(
    "https://raw.githubusercontent.com/golang/go/$kubectlAteGoVersion/LICENSE",
)
val goLicenceFile = layout.buildDirectory.file("kubectl-ate-go-licence/LICENSE").get().asFile
val licenceDirectory = layout.buildDirectory.dir("kubectl-ate-licences").get().asFile
val sourceArchive = layout.buildDirectory.file("kubectl-ate-source/source.tar.gz").get().asFile
val linkedProgram = layout.buildDirectory.file("kubectl-ate/kubectl-ate").get().asFile

extra["kubectlAteSourceArchive"] = kubectlAteSourceArchive
extra["kubectlAteLicenceDirectory"] = licenceDirectory
extra["kubectlAteLicencesSha256"] = kubectlAteLicencesSha256
extra["kubectlAteGoVersion"] = kubectlAteGoVersion

fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

fun download(source: String, target: File) {
    target.parentFile.mkdirs()
    uri(source).toURL().openStream().use { input -> target.outputStream().use { input.copyTo(it) } }
}

fun digestOfTree(root: File): String =
    sha256(
        root.walkTopDown().filter { it.isFile }
            .map { it.relativeTo(root).invariantSeparatorsPath to it }
            .sortedBy { it.first }
            .joinToString("") { (path, file) -> "${sha256(file.readBytes())}  $path\n" }
            .toByteArray(),
    )

fun hasLicenceFile(root: File, module: String, linked: Set<String>): Boolean {
    val own = root.resolve(module)
    val below = own.walkTopDown()
        .onEnter { it == own || it.relativeTo(root).invariantSeparatorsPath !in linked }
    val above = generateSequence(own) { it.parentFile }.takeWhile { it != root }
    return (below + above.flatMap { it.listFiles().orEmpty().asSequence() })
        .any { it.isFile && Regex("(?i)licen[cs]e|copying").containsMatchIn(it.name) }
}

tasks.register("fetchKubectlAteGoLicence") {
    inputs.property("source", goLicenceSource)
    inputs.property("sha256", goLicenceSha256)
    outputs.file(goLicenceFile)
    doLast {
        delete(goLicenceFile)
        download(goLicenceSource, goLicenceFile)
        val actual = sha256(goLicenceFile.readBytes())
        check(actual == goLicenceSha256) {
            delete(goLicenceFile)
            "$goLicenceSource has SHA-256 $actual, expected $goLicenceSha256. Rerun the build to " +
                "download it again. If you changed kubectlAteGoVersion in kubectl-ate-licences.gradle.kts, " +
                "set goLicenceSha256 to the digest of that file."
        }
    }
}

tasks.register("stageKubectlAteLicences") {
    dependsOn("fetchKubectlAteGoLicence")
    inputs.property("source", kubectlAteSourceArchive)
    inputs.property("sha256", kubectlAteLicencesSha256)
    inputs.files(goLicenceFile)
    outputs.dir(licenceDirectory)
    doLast {
        delete(licenceDirectory)
        download(kubectlAteSourceArchive, sourceArchive)
        copy {
            from(tarTree(sourceArchive))
            include("*/LICENSE", "*/_LICENSES/**")
            eachFile { relativePath = RelativePath(true, *relativePath.segments.drop(1).toTypedArray()) }
            includeEmptyDirs = false
            into(licenceDirectory)
        }
        val actual = digestOfTree(licenceDirectory)
        check(actual == kubectlAteLicencesSha256) {
            delete(licenceDirectory)
            "the licence files in $kubectlAteSourceArchive have SHA-256 $actual, expected " +
                "$kubectlAteLicencesSha256. Rerun the build to download them again. If you changed " +
                "kubectlAteCommit in kubectl-ate-licences.gradle.kts, read the new files and set " +
                "kubectlAteLicencesSha256 to their digest."
        }
        goLicenceFile.copyTo(licenceDirectory.resolve("go/LICENSE"))
    }
}

tasks.register("checkKubectlAteLicences") {
    mustRunAfter("stageKubectlAteLicences")
    doLast {
        val program = linkedProgram.readText(Charsets.ISO_8859_1)
        val linked = Regex("(?m)^dep\t([^\t\n]+)\t").findAll(program).map { it.groupValues[1] }.toList()
        check(linked.isNotEmpty()) {
            "$linkedProgram names no linked module. Run fetchKubectlAte, or change checkKubectlAteLicences " +
                "in kubectl-ate-licences.gradle.kts to read the module list of this program."
        }
        val modules = linked.toSet()
        val missing = linked.filterNot { hasLicenceFile(licenceDirectory.resolve("_LICENSES"), it, modules) }
        check(missing.isEmpty()) {
            "kubectl-ate links modules with no licence file in the image: ${missing.joinToString(", ")}. " +
                "Set kubectlAteCommit in kubectl-ate-licences.gradle.kts to the commit of the pinned release. " +
                "If it already matches infra/charts/platform-substrate/upstream.json, add a pinned licence " +
                "file for the named module to the licence directory at _LICENSES/<module path>/LICENSE, " +
                "with source and SHA-256, as for Go."
        }
        check(kubectlAteGoVersion in program) {
            "kubectl-ate is not built with $kubectlAteGoVersion, so the image would hold the wrong Go licence. " +
                "Read its Go version with `go version -m`, then set kubectlAteGoVersion and goLicenceSha256 " +
                "in kubectl-ate-licences.gradle.kts."
        }
    }
}
