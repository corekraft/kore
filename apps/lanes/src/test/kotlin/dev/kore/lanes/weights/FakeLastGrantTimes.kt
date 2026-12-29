package dev.kore.lanes.weights

import java.time.Instant

class FakeLastGrantTimes : LastGrantTimes {
    private val grants = mutableMapOf<String, Instant>()

    fun hold(product: String, at: Instant) {
        grants[product] = at
    }

    override fun lastGrantAt(product: String): Instant? = grants[product]
}
