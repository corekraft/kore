package dev.kore.lanes.weights

import java.time.Instant

interface LastGrantTimes {
    fun lastGrantAt(product: String): Instant?
}

class NoLastGrantTimes : LastGrantTimes {
    override fun lastGrantAt(product: String): Instant? = null
}
