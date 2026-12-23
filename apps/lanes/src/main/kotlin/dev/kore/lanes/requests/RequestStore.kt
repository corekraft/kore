package dev.kore.lanes.requests

import java.util.concurrent.CopyOnWriteArrayList

interface RequestStore {
    fun append(request: Request)

    fun all(): List<Request>
}

class InMemoryRequestStore : RequestStore {
    private val rows = CopyOnWriteArrayList<Request>()

    override fun append(request: Request) {
        rows.add(request)
    }

    override fun all(): List<Request> = rows.toList()
}
