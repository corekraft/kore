package dev.kore.grants.service

class RequestStillPendingException :
    IllegalStateException(
        "The grant request is still being granted. Send create with the same Idempotency-Key to finish it, then remove it.",
    )
