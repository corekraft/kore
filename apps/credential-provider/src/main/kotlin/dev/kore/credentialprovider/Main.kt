package dev.kore.credentialprovider

import java.nio.file.Files

fun main() {
    val settings = ProviderSettings.from(System.getenv())
    if (!settings.enabled) {
        println("credential provider is off: ${ProviderSettings.ENABLED} is not true, so no server starts")
        return
    }
    val grants = GrantsWorkerGrants(settings.grantsUrl!!, { settings.grantsTokenFile?.let { Files.readString(it).trim() } })
    val server = checkNotNull(startIfEnabled(settings, grants, UnconfiguredSecretStore, ::println))
    server.awaitTermination()
}

internal object UnconfiguredSecretStore : SecretStore {
    override fun read(suborg: String, grantName: String): ByteArray? =
        throw IllegalStateException("no secret store is configured yet. A later change adds the OpenBao adapter.")
}
