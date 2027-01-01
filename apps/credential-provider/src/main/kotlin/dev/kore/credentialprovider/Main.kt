package dev.kore.credentialprovider

fun main() {
    val settings = ProviderSettings.from(System.getenv())
    if (!settings.enabled) {
        println("credential provider is off: ${ProviderSettings.ENABLED} is not true, so no server starts")
        return
    }
    val grants = settings.grants!!.workerGrants(writeLine = { line -> println(line) })
    val store = openBaoStoreOf(settings.openBao!!)
    val server = checkNotNull(startIfEnabled(settings, grants, store, writeLine = ::println))
    server.awaitTermination()
}

internal fun openBaoStoreOf(settings: OpenBaoSettings): SecretStore =
    try {
        OpenBaoSecretStore(settings)
    } catch (failure: StoreFailure) {
        throw IllegalStateException("${failure.message}. ${failure.fix.orEmpty()}", failure)
    }
