package dev.kore.lanes.consent

sealed class StoreCheckResult {
    object Allowed : StoreCheckResult()
    object Full : StoreCheckResult()
    object Stopped : StoreCheckResult()
    object NoDurableStore : StoreCheckResult()
}
