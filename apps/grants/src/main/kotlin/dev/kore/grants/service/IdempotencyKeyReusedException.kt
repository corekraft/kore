package dev.kore.grants.service

class IdempotencyKeyReusedException :
    IllegalStateException(
        "The Idempotency-Key was used for another grant request. Send a new key for a new request.",
    )
