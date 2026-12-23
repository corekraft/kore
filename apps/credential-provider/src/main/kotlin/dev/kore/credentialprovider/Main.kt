package dev.kore.credentialprovider

fun main() {
    val settings = ProviderSettings.from(System.getenv())
    if (!settings.enabled) {
        println("credential provider is off: ${ProviderSettings.ENABLED} is not true, so no server starts")
        return
    }
    val grants = settings.grants!!.workerGrants()
    val store = OpenBaoSecretStore(settings.openBao!!)
    val server = checkNotNull(startIfEnabled(settings, grants, store, ::println))
    server.awaitTermination()
}
