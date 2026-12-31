package dev.kore.lanes.claims

import java.util.concurrent.locks.ReentrantLock
import org.springframework.stereotype.Component

@Component
class ClaimLocks {
    val leafLocks: Array<ReentrantLock> = Array(LOCK_STRIPES) { ReentrantLock() }
    val keyLocks: Array<ReentrantLock> = Array(LOCK_STRIPES) { ReentrantLock() }
    val sandboxLocks: Array<ReentrantLock> = Array(LOCK_STRIPES) { ReentrantLock() }
    val turnLock: ReentrantLock = ReentrantLock()

    fun lockLeaf(leaf: Int): ReentrantLock = leafLocks[Math.floorMod(leaf, LOCK_STRIPES)]

    fun lockKey(key: String): ReentrantLock = keyLocks[Math.floorMod(key.hashCode(), LOCK_STRIPES)]

    fun lockSandbox(sandbox: String): ReentrantLock =
        sandboxLocks[Math.floorMod(sandbox.hashCode(), LOCK_STRIPES)]

    private companion object {
        const val LOCK_STRIPES = 64
    }
}
