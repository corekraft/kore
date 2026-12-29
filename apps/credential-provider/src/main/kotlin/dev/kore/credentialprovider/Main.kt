package dev.kore.credentialprovider

fun main() {
    val settings = ProviderSettings.from(System.getenv())
    if (!settings.enabled) {
        println("credential provider is off: ${ProviderSettings.ENABLED} is not true, so no server starts")
        return
    }
    val grants = grantsOf(settings.grants!!)
    val store = openBaoStoreOf(settings.openBao!!)
    val server = checkNotNull(startIfEnabled(settings, grants, store, writeLine = ::println))
    server.awaitTermination()
}

internal fun grantsOf(settings: GrantsSettings): WorkerGrants =
    try {
        settings.workerGrants()
    } catch (failure: GrantsFailure) {
        throw IllegalStateException("${failure.message}. ${failure.fix.orEmpty()}", failure)
    }

internal fun openBaoStoreOf(settings: OpenBaoSettings): SecretStore =
    try {
        OpenBaoSecretStore(settings)
    } catch (failure: StoreFailure) {
        throw IllegalStateException("${failure.message}. ${failure.fix.orEmpty()}", failure)
    }
