import java.security.MessageDigest

val kubectlAteVersion = "v1.1.0"
val kubectlAteSha256 =
    "249ad8d16424c61bc03a941f47212de70288a212407b95084d058532bced320e"
val kubectlAteSource = providers.gradleProperty("kubectlAteSource").getOrElse(
    "https://github.com/agent-substrate/substrate/releases/download/$kubectlAteVersion/kubectl-ate-linux-amd64",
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
                "set kubectlAteSha256 to the digest in the file kubectl-ate-linux-amd64.sha256 of that release."
        }
    }
}
