package dev.kore.flagger.evaluation

import java.nio.ByteBuffer
import java.security.MessageDigest

const val BUCKET_COUNT = 10000

fun bucket(flagKey: String, targetingKey: String): Int {
    require(flagKey.isNotBlank()) {
        "The flagKey is blank. Pass the flag name, the same string as the {flag} part of the path."
    }
    require(targetingKey.isNotBlank()) {
        "The targetingKey is blank. Pass the targeting key of the user. A blank key has no bucket."
    }
    val digest = MessageDigest.getInstance("SHA-256")
        .digest("$flagKey:$targetingKey".toByteArray(Charsets.UTF_8))
    val firstFourBytes = ByteBuffer.wrap(digest).int.toLong() and 0xFFFFFFFFL
    return (firstFourBytes % BUCKET_COUNT).toInt()
}

fun inPercentage(bucket: Int, percentage: Int): Boolean = bucket < percentage * 100
