import java.security.MessageDigest
import java.util.Locale

val kubectlAteVersion = "v1.1.0"
val kubectlAteSha256ByPlatform = mapOf(
    "darwin" to mapOf(
        "arm64" to "8cc3c176094a0f5654f961a357666286496032720862b690f69065e5f9a5f25d",
        "amd64" to "1491a704dbf2d28afc61edcd82b2c2debed9116d32dd54eadbb5982e134de58a",
    ),
    "linux" to mapOf(
        "amd64" to "249ad8d16424c61bc03a941f47212de70288a212407b95084d058532bced320e",
    ),
)
val hostOsName = providers.gradleProperty("kubectlAteOs").getOrElse(System.getProperty("os.name"))
val hostArchName = providers.gradleProperty("kubectlAteArch").getOrElse(System.getProperty("os.arch"))
val hostOs = hostOsName.lowercase(Locale.ROOT).let {
    when {
        it.startsWith("mac") || it.startsWith("darwin") -> "darwin"
        it.startsWith("linux") -> "linux"
        else -> it
    }
}
val hostArch = hostArchName.lowercase(Locale.ROOT).let {
    when (it) {
        "aarch64", "arm64" -> "arm64"
        "amd64", "x86_64", "x64" -> "amd64"
        else -> it
    }
}
val kubectlAteAsset = "kubectl-ate-$hostOs-$hostArch"
val kubectlAteSha256 = kubectlAteSha256ByPlatform[hostOs]?.get(hostArch)
    ?: throw org.gradle.api.GradleException(
        "kubectl-ate $kubectlAteVersion has no pinned digest for $hostOs $hostArch. It is published for " +
            "macOS arm64, macOS amd64 and Linux amd64. Run the build on one of those hosts, or add the " +
            "digest of $kubectlAteAsset to kubectlAteSha256ByPlatform in kubectl-ate.gradle.kts.",
    )
val kubectlAteSource = providers.gradleProperty("kubectlAteSource").getOrElse(
    "https://github.com/agent-substrate/substrate/releases/download/$kubectlAteVersion/$kubectlAteAsset",
)
val kubectlAteDirectory = layout.buildDirectory.dir("kubectl-ate")

extra["kubectlAteVersion"] = kubectlAteVersion
extra["kubectlAteSha256"] = kubectlAteSha256
extra["kubectlAteSource"] = kubectlAteSource
extra["kubectlAteDirectory"] = kubectlAteDirectory.get().asFile

tasks.register("fetchKubectlAte") {
    val program = kubectlAteDirectory.get().file("kubectl-ate").asFile
    inputs.property("source", kubectlAteSource)
    inputs.property("sha256", kubectlAteSha256)
    outputs.file(program)
    doLast {
        program.parentFile.mkdirs()
        uri(kubectlAteSource).toURL().openStream().use { input -> program.outputStream().use { input.copyTo(it) } }
        val actual =
            MessageDigest.getInstance("SHA-256").digest(program.readBytes())
                .joinToString("") { "%02x".format(it) }
        check(actual == kubectlAteSha256) {
            program.delete()
            "kubectl-ate $kubectlAteVersion from $kubectlAteSource has SHA-256 $actual, expected $kubectlAteSha256. " +
                "Rerun the build to download it again. If you changed kubectlAteVersion in kubectl-ate.gradle.kts, " +
                "set the pinned digest for $kubectlAteAsset in kubectlAteSha256ByPlatform to the digest in the file " +
                "$kubectlAteAsset.sha256 of that release."
        }
    }
}
