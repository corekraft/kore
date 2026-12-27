package dev.kore.grants.service

class StaleVersionException(operation: String) :
    IllegalStateException(
        "The grant request changed after you read it. Read it again, then retry $operation with the version the read returns: a retry with a fresh read can help.",
    )
