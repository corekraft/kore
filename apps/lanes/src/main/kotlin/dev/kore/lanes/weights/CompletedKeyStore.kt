package dev.kore.lanes.weights

import java.util.concurrent.ConcurrentHashMap

data class CompletedSetWeight(val product: String, val weight: Long, val reason: String, val version: Long)

interface CompletedKeyStore {
    fun find(key: String): CompletedSetWeight?

    fun record(key: String, completed: CompletedSetWeight)
}

class InMemoryCompletedKeyStore : CompletedKeyStore {
    private val calls = ConcurrentHashMap<String, CompletedSetWeight>()

    override fun find(key: String): CompletedSetWeight? = calls[key]

    override fun record(key: String, completed: CompletedSetWeight) {
        calls[key] = completed
    }
}
