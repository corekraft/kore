package dev.kore.lanes.consent

sealed class ConsentCheckResult {
    object Allowed : ConsentCheckResult()
    object AlreadyCounted : ConsentCheckResult()
    object CountExceeded : ConsentCheckResult()
    object RequestIdReused : ConsentCheckResult()
    object EmptyRequestId : ConsentCheckResult()
    object ClientNotNamed : ConsentCheckResult()
    object Stopped : ConsentCheckResult()
    object NoConsent : ConsentCheckResult()
    object ConsentNotValid : ConsentCheckResult()
    object EndTimePassed : ConsentCheckResult()
    object NotStarted : ConsentCheckResult()
    object HighestNumberTooLarge : ConsentCheckResult()
    object NoDurableStore : ConsentCheckResult()
}
