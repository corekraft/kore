package dev.kore.flagger.evaluation

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.File
import java.nio.ByteBuffer
import java.security.MessageDigest

class BucketTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `keeps each vector in its bucket`() {
        assertEquals(
            emptyList<String>(),
            mismatches(::bucket),
            "The vectors moved. The hash is pinned, so restore the hash. Do not edit a vector to match it.",
        )
    }

    @Test
    fun `holds at least 15 vectors`() {
        assertTrue(
            vectors().size >= MIN_VECTORS,
            "The file $FILE holds ${vectors().size} vectors. Add vectors until it holds $MIN_VECTORS.",
        )
    }

    @Test
    fun `no two vectors share a flag key and a targeting key`() {
        val pairs = vectors().map { flagOf(it) to keyOf(it) }
        assertEquals(
            pairs.size,
            pairs.toSet().size,
            "Two vectors in $FILE share a flag key and a targeting key. Give each vector its own pair.",
        )
    }

    @Test
    fun `a changed hash moves at least one vector`() {
        val moved = mismatches { flag, key -> sha256Bucket("$flag:$key".reversed()) }
        assertTrue(
            moved.isNotEmpty(),
            "Hashing the reversed key moved no vector, so the vectors would not catch a changed hash. Add a vector that the reversed key moves.",
        )
    }

    @Test
    fun `refuses a blank flag key`() {
        val error = assertThrows(IllegalArgumentException::class.java) { bucket("  ", "user-a") }
        assertEquals(
            "The flagKey is blank. Pass the flag name, the same string as the {flag} part of the path.",
            error.message,
        )
    }

    @Test
    fun `refuses a blank targeting key`() {
        val error = assertThrows(IllegalArgumentException::class.java) { bucket("screen", "") }
        assertEquals(
            "The targetingKey is blank. Pass the targeting key of the user. A blank key has no bucket.",
            error.message,
        )
    }

    @Test
    fun `returns a bucket from 0 to 9999 for each generated key`() {
        generatedKeys().forEach { (flag, key) ->
            val value = bucket(flag, key)
            assertTrue(value in 0..9999, "The bucket of $flag and $key is $value, which is outside 0 to 9999.")
        }
    }

    @Test
    fun `raising the percentage from 1 to 10, 50 and 100 drops no user`() {
        val keys = vectors().map { flagOf(it) to keyOf(it) } + generatedKeys()
        keys.forEach { (flag, key) ->
            val value = bucket(flag, key)
            if (inPercentage(value, 1)) {
                listOf(10, 50, 100).forEach { percentage ->
                    assertTrue(
                        inPercentage(value, percentage),
                        "The bucket $value is in at 1 percent but out at $percentage percent. Raising a percentage must keep every user in.",
                    )
                }
            }
        }
    }

    @Test
    fun `a bucket is in a percentage only when it is below the percentage times 100`() {
        assertTrue(inPercentage(99, 1))
        assertFalse(inPercentage(100, 1))
        assertTrue(inPercentage(100, 2))
    }

    @Test
    fun `a hundred percent takes every bucket`() {
        assertTrue((0..9999).all { inPercentage(it, 100) })
    }

    @Test
    fun `returns an Int from a flag key and a targeting key`() {
        val method = Class.forName("dev.kore.flagger.evaluation.BucketsKt")
            .getMethod("bucket", String::class.java, String::class.java)
        assertEquals(Integer.TYPE, method.returnType)
    }

    @Test
    fun `the bucket file imports no logger and no JDBC class`() {
        val imports = File(BUCKETS_SOURCE).readLines().filter { it.startsWith("import ") }
        val refused = imports.filter { line -> REFUSED_IMPORTS.any { line.startsWith("import $it") } }
        assertEquals(
            emptyList<String>(),
            refused,
            "$BUCKETS_SOURCE imports a logger or a JDBC class. Remove these imports, because the raw targeting key must not reach a log or a table.",
        )
    }

    private fun mismatches(hash: (String, String) -> Int): List<String> =
        vectors()
            .filter { hash(flagOf(it), keyOf(it)) != it.path("bucket").intValue() }
            .map { it.path("case").stringValue() }

    private fun vectors(): List<JsonNode> {
        val stream = javaClass.getResourceAsStream("/$FILE")
            ?: error("No vectors file $FILE. Add apps/flagger/src/test/resources/$FILE.")
        return stream.use { mapper.readTree(it) }.path("vectors").toList()
    }

    private fun generatedKeys(): List<Pair<String, String>> =
        (1..GENERATED_KEYS).map { "screen" to "generated-user-$it" }

    private fun flagOf(vector: JsonNode): String = vector.path("flag_key").stringValue()

    private fun keyOf(vector: JsonNode): String = vector.path("targeting_key").stringValue()

    private fun sha256Bucket(input: String): Int {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        val firstFourBytes = ByteBuffer.wrap(digest).int.toLong() and 0xFFFFFFFFL
        return (firstFourBytes % 10000).toInt()
    }

    companion object {
        const val FILE = "bucket-vectors.json"
        const val BUCKETS_SOURCE = "src/main/kotlin/dev/kore/flagger/evaluation/Buckets.kt"
        const val MIN_VECTORS = 15
        const val GENERATED_KEYS = 2000
        val REFUSED_IMPORTS = listOf(
            "org.slf4j",
            "org.apache.commons.logging",
            "org.apache.logging",
            "java.util.logging",
            "java.sql",
            "javax.sql",
            "org.springframework.jdbc",
            "org.postgresql",
        )
    }
}
