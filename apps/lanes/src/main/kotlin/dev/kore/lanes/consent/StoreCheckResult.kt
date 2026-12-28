package dev.kore.lanes.consent

sealed class StoreCheckResult {
    object Allowed : StoreCheckResult()
    object AlreadyCounted : StoreCheckResult()
    object Full : StoreCheckResult()
    object RequestIdReused : StoreCheckResult()
    object Stopped : StoreCheckResult()
    object NoDurableStore : StoreCheckResult()
}
