package dev.kore.credentialprovider

import java.nio.file.Files

fun main() {
    val settings = ProviderSettings.from(System.getenv())
    if (!settings.enabled) {
        println("credential provider is off: ${ProviderSettings.ENABLED} is not true, so no server starts")
        return
    }
    val grants = GrantsWorkerGrants(settings.grantsUrl!!, { settings.grantsTokenFile?.let { Files.readString(it).trim() } })
    val store = OpenBaoSecretStore(settings.openBao!!)
    val server = checkNotNull(startIfEnabled(settings, grants, store, ::println))
    server.awaitTermination()
}
